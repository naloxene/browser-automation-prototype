#!/usr/bin/env node
/**
 * Booking Automation Template
 * 
 * Automates restaurant reservations, appointment booking, etc.
 * Fills date/time forms and checks availability.
 * 
 * Usage:
 *   node booking.js --url="https://example.com/booking" --date="2026-02-15" --time="19:00" [--party-size=2]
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
    join(projectRoot, 'logs', 'booking.log'),
    logMessage,
    { flag: 'a' }
  );
}

async function screenshot(page, name) {
  const timestamp = Date.now();
  const filepath = join(projectRoot, 'screenshots', `booking-${name}-${timestamp}.png`);
  await page.screenshot({ path: filepath, fullPage: true });
  await log(`Screenshot saved: ${filepath}`);
  return filepath;
}

async function fillDateField(page, date) {
  await log(`Looking for date field to fill with: ${date}`);
  
  const dateSelectors = [
    'input[type="date"]',
    'input[name*="date"]',
    'input[id*="date"]',
    'input[placeholder*="date" i]',
    '[data-testid*="date"]'
  ];

  for (const selector of dateSelectors) {
    try {
      const field = page.locator(selector).first();
      if (await field.isVisible({ timeout: 1000 })) {
        await field.fill(date);
        await log(`Filled date field: ${selector}`);
        return true;
      }
    } catch (e) {
      continue;
    }
  }
  
  return false;
}

async function fillTimeField(page, time) {
  await log(`Looking for time field to fill with: ${time}`);
  
  const timeSelectors = [
    'input[type="time"]',
    'select[name*="time"]',
    'select[id*="time"]',
    'input[name*="time"]',
    '[data-testid*="time"]'
  ];

  for (const selector of timeSelectors) {
    try {
      const field = page.locator(selector).first();
      if (await field.isVisible({ timeout: 1000 })) {
        const tagName = await field.evaluate(el => el.tagName.toLowerCase());
        
        if (tagName === 'select') {
          // For select dropdowns, find closest option
          await field.selectOption({ label: time });
        } else {
          await field.fill(time);
        }
        
        await log(`Filled time field: ${selector}`);
        return true;
      }
    } catch (e) {
      continue;
    }
  }
  
  return false;
}

async function fillPartySizeField(page, size) {
  await log(`Looking for party size field to fill with: ${size}`);
  
  const sizeSelectors = [
    'select[name*="party" i]',
    'select[name*="guest" i]',
    'input[name*="party" i]',
    'input[name*="guest" i]',
    '[data-testid*="party"]',
    '[data-testid*="guest"]'
  ];

  for (const selector of sizeSelectors) {
    try {
      const field = page.locator(selector).first();
      if (await field.isVisible({ timeout: 1000 })) {
        const tagName = await field.evaluate(el => el.tagName.toLowerCase());
        
        if (tagName === 'select') {
          await field.selectOption({ value: size.toString() });
        } else {
          await field.fill(size.toString());
        }
        
        await log(`Filled party size field: ${selector}`);
        return true;
      }
    } catch (e) {
      continue;
    }
  }
  
  return false;
}

async function checkAvailability(page) {
  await log('Checking for availability results...');
  
  // Wait a moment for results to load
  await page.waitForTimeout(2000);
  
  const availability = await page.evaluate(() => {
    // Look for common availability indicators
    const availableKeywords = ['available', 'open', 'book now', 'reserve', 'confirm'];
    const unavailableKeywords = ['unavailable', 'fully booked', 'no availability', 'closed'];
    
    const bodyText = document.body.textContent?.toLowerCase() || '';
    
    const hasAvailable = availableKeywords.some(kw => bodyText.includes(kw));
    const hasUnavailable = unavailableKeywords.some(kw => bodyText.includes(kw));
    
    if (hasUnavailable) return { status: 'unavailable', message: 'No availability found' };
    if (hasAvailable) return { status: 'available', message: 'Slots available' };
    
    return { status: 'unknown', message: 'Could not determine availability' };
  });
  
  return availability;
}

async function clickSearchButton(page) {
  await log('Looking for search/check availability button...');
  
  const buttonSelectors = [
    'button[type="submit"]',
    'button:has-text("Check Availability")',
    'button:has-text("Search")',
    'button:has-text("Find")',
    'button:has-text("Book")',
    '[data-testid*="submit"]',
    '[data-testid*="search"]',
    'input[type="submit"]'
  ];

  for (const selector of buttonSelectors) {
    try {
      const button = page.locator(selector).first();
      if (await button.isVisible({ timeout: 1000 })) {
        await button.click();
        await log(`Clicked button: ${selector}`);
        return true;
      }
    } catch (e) {
      continue;
    }
  }
  
  return false;
}

async function main() {
  const { url, date, time } = args;
  const partySize = args['party-size'] || '2';
  
  if (!url || !date || !time) {
    console.error('Usage: node booking.js --url="..." --date="YYYY-MM-DD" --time="HH:MM" [--party-size=2]');
    process.exit(1);
  }

  await log(`Starting booking automation for: ${url}`);
  await log(`Date: ${date}, Time: ${time}, Party Size: ${partySize}`);
  
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
  });
  const page = await context.newPage();

  try {
    await log('Navigating to booking page...');
    await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
    await screenshot(page, 'booking-page');

    // Fill the form fields
    const dateSuccess = await fillDateField(page, date);
    const timeSuccess = await fillTimeField(page, time);
    const sizeSuccess = await fillPartySizeField(page, partySize);
    
    await screenshot(page, 'form-filled');

    // Click search/submit button
    const buttonClicked = await clickSearchButton(page);
    
    if (buttonClicked) {
      await page.waitForTimeout(3000); // Wait for results
      await screenshot(page, 'results');
      
      const availability = await checkAvailability(page);
      await log(`Availability: ${availability.status} - ${availability.message}`);
      
      const result = {
        url,
        date,
        time,
        partySize,
        dateFieldFilled: dateSuccess,
        timeFieldFilled: timeSuccess,
        partySizeFieldFilled: sizeSuccess,
        availability
      };
      
      // Save results
      const resultPath = join(projectRoot, 'logs', `booking-result-${Date.now()}.json`);
      await writeFile(resultPath, JSON.stringify(result, null, 2));
      await log(`Results saved to: ${resultPath}`);
      
      console.log(JSON.stringify({ success: true, data: result }));
    } else {
      await log('Warning: Could not find submit button');
      console.log(JSON.stringify({ 
        success: false, 
        error: 'Could not find submit button',
        partialData: { dateSuccess, timeSuccess, sizeSuccess }
      }));
    }

    await log('Booking automation completed');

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
