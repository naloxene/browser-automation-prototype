#!/usr/bin/env node
/**
 * Form Fill Automation Template
 * 
 * Auto-fills web forms with provided data.
 * Handles common field types: text, email, phone, select, textarea, etc.
 * 
 * Usage:
 *   node form-fill.js --url="https://example.com/form" --data='{"name":"John","email":"john@example.com"}' [--submit]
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
    join(projectRoot, 'logs', 'form-fill.log'),
    logMessage,
    { flag: 'a' }
  );
}

async function screenshot(page, name) {
  const timestamp = Date.now();
  const filepath = join(projectRoot, 'screenshots', `form-${name}-${timestamp}.png`);
  await page.screenshot({ path: filepath, fullPage: true });
  await log(`Screenshot saved: ${filepath}`);
  return filepath;
}

async function findFieldForKey(page, key) {
  // Generate possible selectors based on the key
  const selectors = [
    `input[name="${key}"]`,
    `input[id="${key}"]`,
    `input[name*="${key}" i]`,
    `input[id*="${key}" i]`,
    `input[placeholder*="${key}" i]`,
    `textarea[name="${key}"]`,
    `textarea[id="${key}"]`,
    `textarea[name*="${key}" i]`,
    `select[name="${key}"]`,
    `select[id="${key}"]`,
    `select[name*="${key}" i]`,
    `[data-testid*="${key}" i]`
  ];

  for (const selector of selectors) {
    try {
      const field = page.locator(selector).first();
      if (await field.isVisible({ timeout: 500 })) {
        return { field, selector };
      }
    } catch (e) {
      continue;
    }
  }
  
  return null;
}

async function fillField(page, key, value) {
  await log(`Attempting to fill field: ${key} = ${value}`);
  
  const found = await findFieldForKey(page, key);
  if (!found) {
    await log(`Could not find field for: ${key}`);
    return false;
  }

  const { field, selector } = found;
  
  try {
    const tagName = await field.evaluate(el => el.tagName.toLowerCase());
    const type = await field.evaluate(el => el.getAttribute('type'));
    
    if (tagName === 'select') {
      // For select dropdowns
      try {
        await field.selectOption({ label: value.toString() });
      } catch (e) {
        // Try by value if label fails
        await field.selectOption({ value: value.toString() });
      }
    } else if (type === 'checkbox' || type === 'radio') {
      // For checkboxes and radio buttons
      if (value === true || value === 'true' || value === 'yes' || value === '1') {
        await field.check();
      } else {
        await field.uncheck();
      }
    } else {
      // For text inputs, textarea, etc.
      await field.fill(value.toString());
    }
    
    await log(`Successfully filled ${key} using: ${selector}`);
    return true;
  } catch (error) {
    await log(`Error filling ${key}: ${error.message}`);
    return false;
  }
}

async function fillForm(page, data) {
  const results = {};
  
  for (const [key, value] of Object.entries(data)) {
    const success = await fillField(page, key, value);
    results[key] = success;
  }
  
  return results;
}

async function submitForm(page) {
  await log('Attempting to submit form...');
  
  const submitSelectors = [
    'button[type="submit"]',
    'input[type="submit"]',
    'button:has-text("Submit")',
    'button:has-text("Send")',
    'button:has-text("Continue")',
    'button:has-text("Next")',
    '[data-testid*="submit"]'
  ];

  for (const selector of submitSelectors) {
    try {
      const button = page.locator(selector).first();
      if (await button.isVisible({ timeout: 1000 })) {
        await button.click();
        await log(`Clicked submit button: ${selector}`);
        return true;
      }
    } catch (e) {
      continue;
    }
  }
  
  // Fallback: try form.submit()
  try {
    await page.evaluate(() => {
      const form = document.querySelector('form');
      if (form) {
        form.submit();
        return true;
      }
      return false;
    });
    await log('Submitted form programmatically');
    return true;
  } catch (e) {
    await log('Could not find submit button');
    return false;
  }
}

async function getConfirmationMessage(page) {
  await page.waitForTimeout(2000); // Wait for confirmation
  
  return await page.evaluate(() => {
    // Look for common success messages
    const successSelectors = [
      '.success',
      '.confirmation',
      '[class*="success"]',
      '[class*="confirm"]',
      '[role="alert"]'
    ];
    
    for (const selector of successSelectors) {
      const element = document.querySelector(selector);
      if (element) {
        return element.textContent?.trim();
      }
    }
    
    // Check for URL change
    if (window.location.href.includes('success') || 
        window.location.href.includes('thank') ||
        window.location.href.includes('confirm')) {
      return `Redirected to: ${window.location.href}`;
    }
    
    return null;
  });
}

async function main() {
  const { url, data: dataStr } = args;
  
  if (!url || !dataStr) {
    console.error('Usage: node form-fill.js --url="..." --data=\'{"name":"John","email":"john@example.com"}\' [--submit]');
    process.exit(1);
  }

  let data;
  try {
    data = JSON.parse(dataStr);
  } catch (e) {
    console.error('Error: --data must be valid JSON');
    process.exit(1);
  }

  await log(`Starting form fill automation for: ${url}`);
  await log(`Data: ${JSON.stringify(data)}`);
  
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
  });
  const page = await context.newPage();

  try {
    await log('Navigating to form page...');
    await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
    await screenshot(page, 'before');

    await log('Filling form fields...');
    const fillResults = await fillForm(page, data);
    
    await screenshot(page, 'filled');

    let submitted = false;
    let confirmationMessage = null;

    if (args.submit) {
      submitted = await submitForm(page);
      
      if (submitted) {
        await page.waitForTimeout(3000); // Wait for submission
        await screenshot(page, 'submitted');
        
        confirmationMessage = await getConfirmationMessage(page);
        if (confirmationMessage) {
          await log(`Confirmation: ${confirmationMessage}`);
        }
      }
    }

    const result = {
      url,
      data,
      fillResults,
      submitted,
      confirmationMessage,
      timestamp: new Date().toISOString()
    };

    // Save results
    const resultPath = join(projectRoot, 'logs', `form-result-${Date.now()}.json`);
    await writeFile(resultPath, JSON.stringify(result, null, 2));
    await log(`Results saved to: ${resultPath}`);

    await log('Form fill automation completed');
    console.log(JSON.stringify({ success: true, data: result }));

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
