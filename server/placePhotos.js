// Finds a free photo of a place on Wikipedia, for the trip map.
//
// Only an article with the place's own name (or a redirect from it) counts,
// and only if it is close by. The nearest article would find more photos, but
// can be about something quite different that happened there.
const WIKIPEDIA_URL = 'https://en.wikipedia.org/w/api.php';
const COMMONS_URL = 'https://commons.wikimedia.org/w/api.php';
const USER_AGENT = 'private-trip-planner/1.0';
const TIMEOUT_MS = 8000;
const TRIES = 3; // the connection sometimes stalls, and a fresh one then works
const MAX_RESPONSE_BYTES = 1024 * 1024;
const MAX_TITLES = 50; // the most one request may ask about
const MAX_DISTANCE_KM = 2;
const PHOTO_WIDTH = 960;
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const WAIT_AFTER_FAILURE_MS = 60 * 1000;

// "MoMA, 11 West 53rd Street, New York" is saved whole; the name comes first.
const ownName = (placeName) => placeName.split(',')[0].trim();
const cacheKey = ({ name, lat, lng }) =>
  `${ownName(name).toLowerCase()}|${lat.toFixed(3)}|${lng.toFixed(3)}`;
// These have a meaning of their own in an article title or in the request.
const isUsableTitle = (name) => name !== '' && !/[|#<>[\]{}]/.test(name);

function distanceKm(a, b) {
  const rad = (degrees) => (degrees * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Returns the address without its tracking parts, or null unless it is a
// secure Wikimedia one.
function wikimediaUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || !url.hostname.endsWith('.wikimedia.org')) return null;
    return `${url.origin}${url.pathname}`;
  } catch {
    return null;
  }
}

function plainText(html) {
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#039': "'", nbsp: ' ' };
  return String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#?\w+);/g, (whole, name) => entities[name] ?? whole)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

function createPlacePhotos(db, { fetch = globalThis.fetch, now = Date.now } = {}) {
  let failedAt = null;
  let queue = Promise.resolve();

  async function download(url) {
    const response = await fetch(url.toString(), {
      headers: { 'User-Agent': USER_AGENT },
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return { status: response.status };
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > MAX_RESPONSE_BYTES) return { tooMuch: true };
      chunks.push(chunk);
    }
    return { text: Buffer.concat(chunks).toString('utf8') };
  }

  // Tries again only when no answer came. An answer like "too many requests"
  // is final, because asking again straight away would make it worse.
  async function ask(address, params) {
    const url = new URL(address);
    url.search = new URLSearchParams({
      action: 'query', format: 'json', formatversion: '2', ...params,
    }).toString();
    let answer;
    for (let attempt = 1; !answer; attempt += 1) {
      try {
        answer = await download(url);
      } catch (err) {
        if (attempt === TRIES) throw new Error(`${url.hostname}: ${err.message} (${TRIES} tries)`);
      }
    }
    if (answer.status) throw new Error(`${url.hostname} answered ${answer.status}`);
    if (answer.tooMuch) throw new Error(`${url.hostname} sent too much`);
    const { query } = JSON.parse(answer.text);
    if (!query || !Array.isArray(query.pages)) {
      throw new Error(`${url.hostname} sent an unexpected answer`);
    }
    return query;
  }

  // Returns a Map from place to { file, imageUrl } for those with an article.
  async function findArticles(places) {
    const titles = [...new Set(places.map((place) => ownName(place.name)))];
    const query = await ask(WIKIPEDIA_URL, {
      titles: titles.join('|'),
      redirects: '1',
      prop: 'pageimages|coordinates|pageprops',
      ppprop: 'disambiguation',
      piprop: 'thumbnail|name',
      pithumbsize: String(PHOTO_WIDTH),
      pilicense: 'free',
      pilimit: 'max',
      colimit: 'max',
    });
    const renamed = new Map(
      [...(query.normalized || []), ...(query.redirects || [])].map(({ from, to }) => [from, to])
    );
    const pages = new Map(query.pages.map((page) => [page.title, page]));

    const found = new Map();
    for (const place of places) {
      let title = ownName(place.name);
      // Tidied first, then redirected, so at most a few steps.
      for (let step = 0; step < 4 && renamed.has(title); step += 1) title = renamed.get(title);
      const page = pages.get(title);
      const at = page?.coordinates?.[0];
      const imageUrl = wikimediaUrl(page?.thumbnail?.source);
      if (!page || page.missing || page.pageprops || !at || !imageUrl || !page.pageimage) continue;
      if (distanceKm(place, { lat: at.lat, lng: at.lon }) > MAX_DISTANCE_KM) continue;
      found.set(place, { file: page.pageimage.replace(/_/g, ' '), imageUrl });
    }
    return found;
  }

  // Free pictures must be shown with a credit, so one without details is not used.
  async function findCredits(files) {
    const query = await ask(COMMONS_URL, {
      titles: files.map((file) => `File:${file}`).join('|'),
      prop: 'imageinfo',
      iiprop: 'url|extmetadata',
      iiextmetadatafilter: 'Artist|LicenseShortName',
    });
    const credits = new Map();
    for (const page of query.pages) {
      const info = page.imageinfo?.[0];
      const license = plainText(info?.extmetadata?.LicenseShortName?.value);
      const pageUrl = wikimediaUrl(info?.descriptionurl);
      if (!license || !pageUrl) continue;
      credits.set(page.title.replace(/^File:/, ''), {
        credit: plainText(info.extmetadata.Artist?.value) || 'Wikimedia Commons',
        license,
        pageUrl,
      });
    }
    return credits;
  }

  function known(place) {
    const row = db.prepare('SELECT * FROM place_photos WHERE place_key = ?').get(cacheKey(place));
    return row && now() - row.checked_at_ms <= KEEP_MS ? row : null;
  }

  async function lookUp(places) {
    const wanted = [...new Map(places.map((place) => [cacheKey(place), place])).values()]
      .filter((place) => isUsableTitle(ownName(place.name)) && !known(place))
      .slice(0, MAX_TITLES);
    if (wanted.length === 0) return;
    if (failedAt !== null && now() - failedAt <= WAIT_AFTER_FAILURE_MS) return;
    try {
      const articles = await findArticles(wanted);
      const files = [...new Set([...articles.values()].map((article) => article.file))];
      const credits = files.length > 0 ? await findCredits(files) : new Map();
      const save = db.prepare(
        `INSERT OR REPLACE INTO place_photos
           (place_key, image_url, credit, license, page_url, checked_at_ms)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      db.transaction(() => {
        for (const place of wanted) {
          const article = articles.get(place);
          const credit = article && credits.get(article.file);
          save.run(
            cacheKey(place),
            credit ? article.imageUrl : null,
            credit?.credit ?? null,
            credit?.license ?? null,
            credit?.pageUrl ?? null,
            now()
          );
        }
      })();
      failedAt = null;
    } catch (err) {
      failedAt = now();
      console.warn(`Could not look up place photos: ${err.message}`);
    }
  }

  // places: [{ id, name, lat, lng }]. Returns { [id]: photo } for those with
  // one. Never throws: a trip without these photos still plays.
  async function find(places) {
    // One at a time, so two phones opening a trip together ask only once.
    queue = queue.then(() => lookUp(places));
    await queue;
    const photos = {};
    for (const place of places) {
      const row = known(place);
      if (row?.image_url) {
        photos[place.id] = {
          source: 'wikipedia',
          image_url: row.image_url,
          credit: row.credit,
          license: row.license,
          page_url: row.page_url,
        };
      }
    }
    return photos;
  }

  return { find };
}

module.exports = { createPlacePhotos };
