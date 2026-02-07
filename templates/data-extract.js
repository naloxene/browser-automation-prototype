#!/usr/bin/env node
/**
 * Data Extraction Automation Template
 * 
 * Extracts structured data from web pages (prices, text, tables, lists).
 * Saves results as JSON.
 * 
 * Usage:
 *   node data-extract.js --url="https://example.com" --selectors='{"title":"h1","price":".price"}'
 *   node data-extract.js --url="https://example.com" --table=true
 */

import { chromium } from 'playwright';
import { writeFile } from 'fs/promises';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(__dirname, '..');

const args = process.argv.slice(2).reduce((acc, arg) => {
  const [key, value] = arg.split('=');
  acc[key.replace(/^--/, '')] = value || true;
  return acc;
}, {});

async function log(message) {
  const timestamp = new Date().toISOString();
  const logMessage = `[${timestamp}] ${message}\n`;
  console.log(logMessage.trim());
  await writeFile(
    join(projectRoot, 'logs', 'data-extract.log'),
    logMessage,
    { flag: 'a' }
  );
}

async function screenshot(page, name) {
  const timestamp = Date.now();
  const filepath = join(projectRoot, 'screenshots', `extract-${name}-${timestamp}.png`);
  await page.screenshot({ path: filepath, fullPage: true });
  await log(`Screenshot saved: ${filepath}`);
  return filepath;
}

async function extractBySelectors(page, selectors) {
  await log('Extracting data using custom selectors...');
  
  const data = {};
  
  for (const [key, selector] of Object.entries(selectors)) {
    try {
      const elements = await page.locator(selector).all();
      
      if (elements.length === 0) {
        data[key] = null;
        await log(`No elements found for ${key}: ${selector}`);
      } else if (elements.length === 1) {
        data[key] = await elements[0].textContent();
        await log(`Extracted ${key}: ${data[key]?.slice(0, 50)}...`);
      } else {
        data[key] = await Promise.all(
          elements.map(el => el.textContent())
        );
        await log(`Extracted ${key} (${elements.length} items)`);
      }
    } catch (error) {
      data[key] = null;
      await log(`Error extracting ${key}: ${error.message}`);
    }
  }
  
  return data;
}

async function extractTable(page) {
  await log('Extracting table data...');
  
  const tables = await page.evaluate(() => {
    const tableElements = Array.from(document.querySelectorAll('table'));
    
    return tableElements.map((table, tableIndex) => {
      const headers = Array.from(table.querySelectorAll('th'))
        .map(th => th.textContent?.trim() || '');
      
      const rows = Array.from(table.querySelectorAll('tr'))
        .map(tr => {
          const cells = Array.from(tr.querySelectorAll('td'))
            .map(td => td.textContent?.trim() || '');
          return cells.length > 0 ? cells : null;
        })
        .filter(row => row !== null);
      
      return {
        index: tableIndex,
        headers: headers.length > 0 ? headers : null,
        rows,
        rowCount: rows.length
      };
    });
  });
  
  if (tables.length === 0) {
    await log('No tables found on page');
  } else {
    await log(`Extracted ${tables.length} table(s)`);
  }
  
  return tables;
}

async function extractLists(page) {
  await log('Extracting list data...');
  
  const lists = await page.evaluate(() => {
    const ulElements = Array.from(document.querySelectorAll('ul'));
    const olElements = Array.from(document.querySelectorAll('ol'));
    
    const extract = (elements, type) => {
      return elements.map((list, index) => {
        const items = Array.from(list.querySelectorAll('li'))
          .map(li => li.textContent?.trim() || '');
        
        return {
          type,
          index,
          items,
          itemCount: items.length
        };
      }).filter(list => list.itemCount > 0);
    };
    
    return {
      unordered: extract(ulElements, 'ul'),
      ordered: extract(olElements, 'ol')
    };
  });
  
  const totalLists = lists.unordered.length + lists.ordered.length;
  await log(`Extracted ${totalLists} list(s)`);
  
  return lists;
}

async function extractMetadata(page) {
  await log('Extracting page metadata...');
  
  const metadata = await page.evaluate(() => {
    const getMeta = (name) => {
      const element = document.querySelector(`meta[name="${name}"], meta[property="${name}"]`);
      return element?.getAttribute('content') || null;
    };
    
    return {
      title: document.title,
      description: getMeta('description') || getMeta('og:description'),
      keywords: getMeta('keywords'),
      author: getMeta('author'),
      url: window.location.href,
      canonicalUrl: document.querySelector('link[rel="canonical"]')?.getAttribute('href'),
      ogImage: getMeta('og:image'),
      ogTitle: getMeta('og:title')
    };
  });
  
  return metadata;
}

async function extractAll(page) {
  await log('Performing comprehensive data extraction...');
  
  const data = {
    metadata: await extractMetadata(page),
    tables: await extractTable(page),
    lists: await extractLists(page),
    headings: await page.evaluate(() => {
      return {
        h1: Array.from(document.querySelectorAll('h1')).map(h => h.textContent?.trim()),
        h2: Array.from(document.querySelectorAll('h2')).map(h => h.textContent?.trim()),
        h3: Array.from(document.querySelectorAll('h3')).map(h => h.textContent?.trim())
      };
    }),
    links: await page.evaluate(() => {
      return Array.from(document.querySelectorAll('a[href]'))
        .slice(0, 50) // Limit to first 50 links
        .map(a => ({
          text: a.textContent?.trim(),
          href: a.href
        }));
    })
  };
  
  return data;
}

async function main() {
  const { url, selectors: selectorsStr, table, all } = args;
  
  if (!url) {
    console.error('Usage: node data-extract.js --url="..." [--selectors=\'{"key":"selector"}\'] [--table] [--all]');
    process.exit(1);
  }

  await log(`Starting data extraction for: ${url}`);
  
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
  });
  const page = await context.newPage();

  try {
    await log('Navigating to page...');
    await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
    await screenshot(page, 'page');

    let extractedData = {};

    if (all) {
      // Extract everything
      extractedData = await extractAll(page);
    } else if (table) {
      // Extract tables only
      extractedData.tables = await extractTable(page);
      extractedData.metadata = await extractMetadata(page);
    } else if (selectorsStr) {
      // Extract using custom selectors
      const selectors = JSON.parse(selectorsStr);
      extractedData.custom = await extractBySelectors(page, selectors);
      extractedData.metadata = await extractMetadata(page);
    } else {
      // Default: extract basic metadata
      extractedData = await extractMetadata(page);
    }

    extractedData.extractedAt = new Date().toISOString();
    extractedData.url = url;

    // Save results to JSON
    const resultPath = join(projectRoot, 'logs', `extract-result-${Date.now()}.json`);
    await writeFile(resultPath, JSON.stringify(extractedData, null, 2));
    await log(`Results saved to: ${resultPath}`);

    await log('Data extraction completed successfully');
    console.log(JSON.stringify({ success: true, data: extractedData }));

  } catch (error) {
    await log(`Error: ${error.message}`);
    await screenshot(page, 'error').catch(() => {});
    console.error(JSON.stringify({ success: false, error: error.message }));
    process.exit(1);
  } finally {
    await browser.close();
  }
}

main();
