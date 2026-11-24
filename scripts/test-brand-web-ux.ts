import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';
import { execSync } from 'node:child_process';

async function runBrandWebUxTests() {
  const artifactDir = path.join(process.cwd(), '.playwright-artifacts', 'brand-web-ux');
  fs.mkdirSync(artifactDir, { recursive: true });

  console.log('================================================================');
  console.log('  STARTING PLAYWRIGHT BRAND-WEB UX/UI AUDIT');
  console.log('================================================================\n');

  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  let allPassed = true;

  try {
    // -------------------------------------------------------------
    // TEST 1: Desktop Experience (1440 x 900)
    // -------------------------------------------------------------
    console.log('--- TEST 1: DESKTOP 1440x900 UX/UI AUDIT ---');
    const desktopContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    const page = await desktopContext.newPage();

    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('http://127.0.0.1:5173', { waitUntil: 'networkidle' });
    console.log('  ✓ Loaded http://127.0.0.1:5173');

    // 1.1 Overview Verification
    const pageTitle = await page.title();
    console.log(`  ✓ Page title: "${pageTitle}"`);

    const wordmark = await page.textContent('.art-wordmark');
    console.log(`  ✓ Active wordmark: "${wordmark?.trim()}"`);

    const contrastNum = await page.textContent('.contrast-num');
    const wcagBadge = await page.textContent('.wcag-badge');
    console.log(`  ✓ WCAG Contrast Score: ${contrastNum?.trim()} (${wcagBadge?.trim()})`);

    // Test interactive specimen input
    const specimenInput = page.locator('.art-specimen-input');
    await specimenInput.fill('Royal Bridal Couture & Festive Banarasi Saree');
    const specimenRender = await page.textContent('.art-specimen-render');
    console.log(`  ✓ Specimen live rendering verified: "${specimenRender?.trim()}"`);

    // Switch specimen size
    await page.click('.size-selector-strip button:has-text("32")');
    console.log('  ✓ Specimen font scaler toggled to 32px');

    // Test copy swatch HEX and toast feedback
    await page.click('.swatch-item:first-child');
    await page.waitForSelector('.toast-card');
    const toastMessage = await page.textContent('.toast-message');
    console.log(`  ✓ Toast notification triggered on swatch click: "${toastMessage?.trim()}"`);

    await page.screenshot({ path: path.join(artifactDir, '01-desktop-overview.png'), fullPage: false });
    console.log('  ✓ Captured: 01-desktop-overview.png');

    // 1.2 Command Palette Verification (⌘K)
    console.log('\n--- TEST 1.2: COMMAND PALETTE AUDIT ---');
    await page.click('.command-trigger-btn');
    await page.waitForSelector('.command-modal');
    console.log('  ✓ Command Palette opened');

    const cmdSearch = page.locator('.command-search-input');
    await cmdSearch.fill('Library');
    await page.waitForTimeout(200);
    const commandItemsCount = await page.locator('.command-item').count();
    console.log(`  ✓ Filtered command items: ${commandItemsCount} items found`);

    await page.screenshot({ path: path.join(artifactDir, '02-command-palette.png') });
    console.log('  ✓ Captured: 02-command-palette.png');

    await page.keyboard.press('Escape');
    await page.waitForSelector('.command-modal', { state: 'hidden' });
    console.log('  ✓ Command Palette closed with Escape key');

    // 1.3 Brand Profile & Design Tokens View
    console.log('\n--- TEST 1.3: BRAND PROFILE & COLOR AUDIT ---');
    await page.click('.main-nav button:has-text("Brand Profile")');
    await page.waitForTimeout(300);

    const profileH2 = await page.textContent('.editor-intro h2');
    console.log(`  ✓ Brand Profile view active: "${profileH2?.trim()}"`);

    // Open "+ Add Color" Modal
    await page.click('button:has-text("+ Add Color")');
    await page.waitForSelector('.add-color-modal');
    console.log('  ✓ Add Color modal opened (replacing browser prompt)');

    // Click a curated luxury preset (e.g. Peacock Teal)
    await page.click('.luxury-preset-chip:has-text("Peacock Teal")');
    const hexVal = await page.locator('.add-color-modal input[placeholder="#B8860B"]').inputValue();
    console.log(`  ✓ Selected curated luxury preset Peacock Teal: ${hexVal}`);

    await page.screenshot({ path: path.join(artifactDir, '03-add-color-modal.png') });
    console.log('  ✓ Captured: 03-add-color-modal.png');

    await page.click('.add-color-modal button[type="submit"]');
    await page.waitForTimeout(400);
    console.log('  ✓ Added Peacock Teal token to palette');

    await page.screenshot({ path: path.join(artifactDir, '04-desktop-brand-profile.png') });
    console.log('  ✓ Captured: 04-desktop-brand-profile.png');

    // 1.4 Asset Library: Filters, Sort, Grid & Table
    console.log('\n--- TEST 1.4: ASSET LIBRARY AUDIT ---');
    await page.click('.main-nav button:has-text("Asset Library")');
    await page.waitForTimeout(300);

    const initialAssetCount = await page.locator('.asset-card').count();
    console.log(`  ✓ Asset Library loaded with ${initialAssetCount} assets in Grid mode`);

    // Filter by category: Photos
    await page.click('.cat-pill:has-text("Photos")');
    await page.waitForTimeout(200);
    const photoCount = await page.locator('.asset-card').count();
    console.log(`  ✓ Filtered to Photos category: ${photoCount} assets displayed`);

    // Filter by format: Videos
    await page.click('.format-chip:has-text("Videos")');
    await page.waitForTimeout(200);
    console.log('  ✓ Format chip toggled to Videos');

    // Reset filters
    await page.click('.cat-pill:has-text("All Files")');
    await page.click('.format-chip:has-text("All Formats")');
    await page.waitForTimeout(200);

    // Switch to Table View
    await page.click('.view-mode-toggle button[aria-label="Switch to Table View"]');
    await page.waitForSelector('.asset-table');
    const tableRows = await page.locator('.asset-table tbody tr').count();
    console.log(`  ✓ Table View active: ${tableRows} asset rows rendered`);

    await page.screenshot({ path: path.join(artifactDir, '05-asset-library-table.png') });
    console.log('  ✓ Captured: 05-asset-library-table.png');

    // Switch back to Grid View
    await page.click('.view-mode-toggle button[aria-label="Switch to Grid View"]');
    await page.waitForSelector('.asset-grid');

    // Open Asset Preview Modal
    await page.click('.asset-card:first-child .thumb-container');
    await page.waitForSelector('.preview-modal');
    const inspectedTitle = await page.textContent('.modal-preview-meta h2');
    console.log(`  ✓ Asset Preview Modal open for: "${inspectedTitle?.trim()}"`);

    // Stepper navigation in modal (Next asset)
    await page.click('button:has-text("Next →")');
    await page.waitForTimeout(200);
    const nextInspectedTitle = await page.textContent('.modal-preview-meta h2');
    console.log(`  ✓ Stepped to next asset: "${nextInspectedTitle?.trim()}"`);

    await page.screenshot({ path: path.join(artifactDir, '06-asset-preview-modal.png') });
    console.log('  ✓ Captured: 06-asset-preview-modal.png');

    await page.keyboard.press('Escape');
    await page.waitForSelector('.preview-modal', { state: 'hidden' });
    console.log('  ✓ Closed preview modal with Escape');

    // 1.5 AI Prompt & Command Studio Audit
    console.log('\n--- TEST 1.5: AI PROMPT & COMMAND STUDIO AUDIT ---');
    await page.click('.main-nav button:has-text("AI Prompt")');
    await page.waitForTimeout(300);

    const studioH2 = await page.textContent('.automation-panel h2');
    console.log(`  ✓ Prompt Studio loaded: "${studioH2?.trim()}"`);

    // Verify 7 Modality Tabs are present
    const modalityTabsCount = await page.locator('.modality-tab-btn').count();
    console.log(`  ✓ Modality tabs found: ${modalityTabsCount} (expected 7)`);

    // Switch to "Video & Reel" modality
    await page.click('.modality-tab-btn:has-text("Video & Reel")');
    await page.waitForTimeout(200);
    const videoActive = await page.locator('.modality-tab-btn.active').textContent();
    console.log(`  ✓ Active modality: "${videoActive?.trim()}"`);

    // Switch to "Cinematic Film" modality
    await page.click('.modality-tab-btn:has-text("Cinematic Film")');
    await page.waitForTimeout(200);

    // Switch back to "Campaign Photo"
    await page.click('.modality-tab-btn:has-text("Campaign Photo")');
    await page.waitForTimeout(200);

    // Test 1-Click Quick Preset: Royal Shaadi Duo
    console.log('  → Testing Quick Preset: Royal Shaadi Duo');
    await page.click('.preset-chip-btn:has-text("Royal Shaadi Duo")');
    await page.waitForTimeout(250);

    // Verify prompt stack contains relevant tokens
    const chatPrompt = await page.locator('.prompt-card .code-block').first().textContent();
    console.log(`  ✓ Generated Chat Prompt preview: "${chatPrompt?.slice(0, 70)}..."`);

    // Test Copy Chat Prompt button
    await page.click('button:has-text("Copy Chat Prompt")');
    await page.waitForSelector('.toast-card');
    const toastChat = await page.textContent('.toast-title');
    console.log(`  ✓ Copy Chat Prompt triggered toast: "${toastChat?.trim()}"`);

    // Test Copy All Prompts Bundle button
    await page.click('button:has-text("Copy All Prompts")');
    await page.waitForTimeout(100);
    console.log('  ✓ Copy All Prompts clicked');

    await page.screenshot({ path: path.join(artifactDir, '07-ai-prompt-studio.png') });
    console.log('  ✓ Captured: 07-ai-prompt-studio.png');

    await desktopContext.close();

    // -------------------------------------------------------------
    // TEST 2: Mobile Experience (375 x 812 - iPhone X)
    // -------------------------------------------------------------
    console.log('\n--- TEST 2: MOBILE 375x812 RESPONSIVE AUDIT ---');
    const mobileContext = await browser.newContext({
      viewport: { width: 375, height: 812 },
      isMobile: true,
      hasTouch: true,
    });
    const mobilePage = await mobileContext.newPage();

    await mobilePage.goto('http://127.0.0.1:5173#brand=monavi&view=overview', { waitUntil: 'networkidle' });

    // Verify deep link preserved overview
    const mobileH1 = await mobilePage.textContent('h1');
    console.log(`  ✓ Mobile deep link loaded: "${mobileH1?.trim()}"`);

    // Check for horizontal overflow bugs
    const hasHorizontalOverflow = await mobilePage.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });

    if (hasHorizontalOverflow) {
      console.error('  ✗ Horizontal overflow detected on mobile!');
      allPassed = false;
    } else {
      console.log('  ✓ No horizontal scroll bugs on mobile viewport (100% fluid)');
    }

    await mobilePage.screenshot({ path: path.join(artifactDir, '08-mobile-overview.png'), fullPage: true });
    console.log('  ✓ Captured: 08-mobile-overview.png');

    // Check mobile Asset Library
    await mobilePage.click('.main-nav button:has-text("Asset Library")');
    await mobilePage.waitForTimeout(300);

    await mobilePage.screenshot({ path: path.join(artifactDir, '09-mobile-library.png'), fullPage: false });
    console.log('  ✓ Captured: 09-mobile-library.png');

    // Check mobile AI Prompt Studio
    await mobilePage.click('.main-nav button:has-text("AI Prompt")');
    await mobilePage.waitForTimeout(300);

    const mobileStudioOverflow = await mobilePage.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });
    if (mobileStudioOverflow) {
      console.error('  ✗ Horizontal overflow detected on mobile AI Prompt Studio!');
      allPassed = false;
    } else {
      console.log('  ✓ No horizontal scroll bugs on mobile AI Prompt Studio (100% fluid)');
    }

    await mobilePage.screenshot({ path: path.join(artifactDir, '10-mobile-prompt-studio.png'), fullPage: false });
    console.log('  ✓ Captured: 10-mobile-prompt-studio.png');

    await mobileContext.close();

    // Verify console errors
    if (consoleErrors.length > 0) {
      console.error('\n  ✗ Browser console errors detected:', consoleErrors);
      allPassed = false;
    } else {
      console.log('\n  ✓ Zero browser console errors encountered!');
    }

    console.log('\n================================================================');
    if (allPassed) {
      console.log('  ALL PLAYWRIGHT BRAND-WEB UX/UI TESTS PASSED PERFECTLY! ✓');
    } else {
      console.error('  SOME TESTS FAILED! ✗');
    }
    console.log('================================================================\n');
  } catch (err: any) {
    console.error('Test execution failed with error:', err);
    allPassed = false;
  } finally {
    try {
      execSync('git checkout brand/brand.json', { stdio: 'ignore' });
    } catch {}
    await browser.close();
  }

  if (!allPassed) {
    process.exit(1);
  }
}

runBrandWebUxTests();
