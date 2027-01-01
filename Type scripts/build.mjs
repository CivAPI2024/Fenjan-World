import fs from 'node:fs';

import path from 'node:path';



/**

 * Fenjan.World Static Catalog Build Script

 * Fetches the published Google Sheets CSV, normalizes rows, and writes

 * JSON/JS outputs into your site's folder layout.

 */



const CONFIG = {

  csvUrl:

    process.env.FENJAN_CSV_URL ||

    'https://docs.google.com/spreadsheets/d/e/2PACX-1vQBgluOmVFwE7Qlfn6FsM8Ztusuifr41fRccscoH0CFmyDtU899A--DfH8SiNsStsA-fC2Mss-QEiwV/pub?output=csv',

  // Adjust these paths to match your repo's folder layout

  paths: {

    cacheCsv: 'data/catalog.csv',

    outputJson: 'src/data/products.json',

    outputMetaJson: 'src/data/catalog-meta.json',

    publicJson: 'public/data/products.json',

  },

  // Set to true to keep a local fallback if the network fetch fails

  fallbackToCachedCsv: true,

};



function parseCsv(text) {

  const rows = [];

  let row = [];

  let field = '';

  let inQuotes = false;



  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');



  for (let i = 0; i < normalized.length; i++) {

    const ch = normalized[i];

    const next = normalized[i + 1];



    if (inQuotes) {

      if (ch === '"' && next === '"') {

        field += '"';

        i++;

      } else if (ch === '"') {

        inQuotes = false;

      } else {

        field += ch;

      }

    } else if (ch === '"') {

      inQuotes = true;

    } else if (ch === ',') {

      row.push(field);

      field = '';

    } else if (ch === '\n') {

      row.push(field);

      if (row.some((cell) => cell.trim() !== '')) {

        rows.push(row);

      }

      row = [];

      field = '';

    } else {

      field += ch;

    }

  }



  if (field.length > 0 || row.length > 0) {

    row.push(field);

    if (row.some((cell) => cell.trim() !== '')) {

      rows.push(row);

    }

  }



  if (rows.length === 0) return [];



  const headers = rows[0].map((h) => h.trim());

  return rows.slice(1).map((cells) => {

    const record = {};

    headers.forEach((header, idx) => {

      record[header] = (cells[idx] ?? '').trim();

    });

    return record;

  });

}



function slugify(value) {

  return String(value || '')

    .toLowerCase()

    .normalize('NFKD')

    .replace(/[\u0300-\u036f]/g, '')

    .replace(/[^a-z0-9]+/g, '-')

    .replace(/^-+|-+$/g, '');

}



function appendUtm(rawUrl, slug) {

  if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return rawUrl || '';

  try {

    const url = new URL(rawUrl);

    if (!url.searchParams.has('utm_source')) {

      url.searchParams.set('utm_source', 'fenjan.world');

    }

    if (!url.searchParams.has('utm_medium')) {

      url.searchParams.set('utm_medium', 'directory');

    }

    if (slug && !url.searchParams.has('utm_campaign')) {

      url.searchParams.set('utm_campaign', slug);

    }

    return url.toString();

  } catch {

    return rawUrl;

  }

}



function normalizeProduct(row, index) {

  const itemName = row['Item Name'] || row['item_name'] || row['Name'] || '';

  const brand = row['Brand'] || row['brand'] || '';

  const category = row['Category'] || row['category'] || 'Uncategorized';

  const subcategory = row['Subcategory'] || row['subcategory'] || '';

  const description =

    row['Suitable Description'] || row['Description'] || row['description'] || '';

  const imageUrl = row['Image URL'] || row['image_url'] || '';

  const originalUrl =

    row['Original Website URL'] || row['Website URL'] || row['url'] || '';

  const localAvailability =

    row['Local Availability'] || row['local_availability'] || 'global_ref';

  const brewCompatibility =

    row['Brew Compatibility'] || row['brew_compat'] || '';

  const referencePrice =

    row['Reference Price'] || row['price'] || '';

  const stockStatus =

    row['Stock Status'] || row['stock_status'] || 'unknown';

  const lastUpdated =

    row['Last Updated'] || row['last_updated'] || '';



  const slug = slugify(`${brand}-${itemName}`) || `item-${index + 1}`;



  return {

    id: `${index + 1}`,

    slug,

    name: itemName,

    brand,

    category,

    subcategory,

    description,

    imageUrl,

    originalUrl,

    outboundUrl: appendUtm(originalUrl, slug),

    localAvailability,

    brewCompatibility,

    referencePrice,

    stockStatus,

    lastUpdated,

  };

}



async function fetchCsvText() {

  const cachePath = path.resolve(CONFIG.paths.cacheCsv);



  try {

    const response = await fetch(CONFIG.csvUrl, {

      headers: { 'User-Agent': 'FenjanWorld-Builder/1.0' },

    });

    if (!response.ok) {

      throw new Error(`HTTP ${response.status} ${response.statusText}`);

    }

    const text = await response.text();

    fs.mkdirSync(path.dirname(cachePath), { recursive: true });

    fs.writeFileSync(cachePath, text, 'utf8');

    return { text, source: 'remote' };

  } catch (err) {

    if (CONFIG.fallbackToCachedCsv && fs.existsSync(cachePath)) {

      console.warn(

        `[fenjan:build] Remote fetch failed (${err.message}). Using cached ${CONFIG.paths.cacheCsv}.`

      );

      return { text: fs.readFileSync(cachePath, 'utf8'), source: 'cache' };

    }

    throw err;

  }

}



function writeJson(filePath, data) {

  const resolved = path.resolve(filePath);

  fs.mkdirSync(path.dirname(resolved), { recursive: true });

  fs.writeFileSync(resolved, JSON.stringify(data, null, 2) + '\n', 'utf8');

}



async function main() {

  const { text, source } = await fetchCsvText();

  const rawRows = parseCsv(text);



  const products = rawRows

    .map(normalizeProduct)

    .filter((item) => item.name.length > 0);



  const categories = [...new Set(products.map((p) => p.category))].sort();

  const brands = [...new Set(products.map((p) => p.brand).filter(Boolean))].sort();



  const meta = {

    source,

    csvUrl: CONFIG.csvUrl,

    builtAt: new Date().toISOString(),

    totalProducts: products.length,

    categories,

    brands,

  };



  writeJson(CONFIG.paths.outputJson, products);

  writeJson(CONFIG.paths.outputMetaJson, meta);

  writeJson(CONFIG.paths.publicJson, products);



  console.log(

    `[fenjan:build] Wrote ${products.length} products (${source}) -> ${CONFIG.paths.outputJson}`

  );

}



main().catch((err) => {

  console.error('[fenjan:build] Failed:', err);

  process.exit(1);

});
