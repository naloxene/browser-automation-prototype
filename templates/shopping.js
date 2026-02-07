#!/usr/bin/env node
/**
 * Shopping Automation Template
 * 
 * Extracts product information (price, availability) from e-commerce sites.
 * Optionally adds items to cart.
 * 
 * Usage:
 *   node shopping.js --url="https://example.com/product" [--add-to-cart]
 */

import { chromium } from 'playwright';
import { writeFile } from 'fs/promises';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(__dirname, '..');

// Parse command line arguments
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
    join(projectRoot, 'logs', 'shopping.log'),
    logMessage,
    { flag: 'a' }
  );
}

async function screenshot(page, name) {
  const timestamp = Date.now();
  const filepath = join(projectRoot, 'screenshots', `shopping-${name}-${timestamp}.png`);
  await page.screenshot({ path: filepath, fullPage: true });
  await log(`Screenshot saved: ${filepath}`);
  return filepath;
}

async function extractProductInfo(page) {
  // Generic selectors for common e-commerce patterns
  const info = await page.evaluate(() => {
    // Try common price selectors
    const priceSelectors = [
      '[data-price]',
      '.price',
      '[class*="price"]',
      '#price',
      '[itemprop="price"]',
      '.a-price .a-offscreen', // Amazon
      '[data-testid*="price"]'
    ];
    
    let price = null;
    for (const selector of priceSelectors) {
      const element = document.querySelector(selector);
      if (element) {
        price = element.textContent?.trim() || element.getAttribute('content');
        if (price) break;
      }
    }

    // Try common title selectors
    const titleSelectors = [
      'h1',
      '[data-testid*="title"]',
      '[class*="product"][class*="title"]',
      '.product-name',
      '[itemprop="name"]'
    ];
    
    let title = null;
    for (const selector of titleSelectors) {
      const element = document.querySelector(selector);
      if (element) {
        title = element.textContent?.trim();
        if (title) break;
      }
    }

    // Try common availability selectors
    const availabilitySelectors = [
      '[data-availability]',
      '.availability',
      '[class*="stock"]',
      '[class*="available"]',
      '#availability',
      '[itemprop="availability"]'
    ];
    
    let availability = 'Unknown';
    for (const selector of availabilitySelectors) {
      const element = document.querySelector(selector);
      if (element) {
        availability = element.textContent?.trim() || element.getAttribute('content') || 'In Stock';
        break;
      }
    }

    return { title, price, availability, url: window.location.href };
  });

  return info;
}

async function addToCart(page) {
  await log('Attempting to add to cart...');
  
  // Common add-to-cart button selectors
  const cartSelectors = [
    'button[name="add-to-cart"]',
    'button[id*="add-to-cart"]',
    'button[class*="add-to-cart"]',
    '[data-testid*="add-to-cart"]',
    'button:has-text("Add to Cart")',
    'button:has-text("Add to Bag")',
    '#add-to-cart-button' // Amazon
  ];

  for (const selector of cartSelectors) {
    try {
      const button = await page.locator(selector).first();
      if (await button.isVisible({ timeout: 1000 })) {
        await button.click();
        await log('Clicked add to cart button');
        await page.waitForTimeout(2000); // Wait for cart update
        return true;
      }
    } catch (e) {
      // Try next selector
      continue;
    }
  }
  
  await log('Could not find add to cart button');
  return false;
}

async function main() {
  const url = args.url;
  
  if (!url) {
    console.error('Usage: node shopping.js --url="https://example.com/product" [--add-to-cart]');
    process.exit(1);
  }

  await log(`Starting shopping automation for: ${url}`);
  
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
  });
  const page = await context.newPage();

  try {
    await log('Navigating to product page...');
    await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
    await screenshot(page, 'product-page');

    await log('Extracting product information...');
    const productInfo = await extractProductInfo(page);
    
    await log(`Product: ${productInfo.title || 'Unknown'}`);
    await log(`Price: ${productInfo.price || 'Not found'}`);
    await log(`Availability: ${productInfo.availability}`);

    // Add to cart if requested
    if (args['add-to-cart']) {
      const added = await addToCart(page);
      if (added) {
        await screenshot(page, 'cart-confirmation');
        productInfo.addedToCart = true;
      } else {
        productInfo.addedToCart = false;
      }
    }

    // Save results to JSON
    const resultPath = join(projectRoot, 'logs', `shopping-result-${Date.now()}.json`);
    await writeFile(resultPath, JSON.stringify(productInfo, null, 2));
    await log(`Results saved to: ${resultPath}`);

    await log('Shopping automation completed successfully');
    
    // Output JSON for wrapper script
    console.log(JSON.stringify({ success: true, data: productInfo }));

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
