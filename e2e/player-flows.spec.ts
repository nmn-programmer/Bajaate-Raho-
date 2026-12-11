/*
 * Check the player flows.spec user flow in a browser.
 * Exercise visible app behavior with Playwright and realistic input.
 * Runs against the Next.js server configured in `playwright.config.ts`.
 */

import { expect, test, type Locator, type Page } from '@playwright/test';

function createWavFilePayload(name: string, durationSeconds = 12) {
  const sampleRate = 22_050;
  const sampleCount = sampleRate * durationSeconds;
  const dataBytes = sampleCount * 2;
  const wav = Buffer.alloc(44 + dataBytes);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + dataBytes, 4);
  wav.write('WAVE', 8);
  wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(dataBytes, 40);

  for (let sample = 0; sample < sampleCount; sample++) {
    const amplitude = Math.sin((2 * Math.PI * 440 * sample) / sampleRate) * 1200;
    wav.writeInt16LE(amplitude, 44 + sample * 2);
  }

  return { name, mimeType: 'audio/wav', buffer: wav };
}

function createMp3FilePayload(name: string) {
  // MPEG-1 Layer III, 128 kbps / 44.1 kHz frames. The editor flow only needs
  // the valid frame headers; audio playback itself is covered by WAV fixtures.
  const frameLength = 417;
  const frameCount = 420;
  const mp3 = Buffer.alloc(frameLength * frameCount);
  for (let frame = 0; frame < frameCount; frame++) {
    const offset = frame * frameLength;
    mp3[offset] = 0xff;
    mp3[offset + 1] = 0xfb;
    mp3[offset + 2] = 0x90;
    mp3[offset + 3] = 0x64;
  }
  return { name, mimeType: 'audio/mpeg', buffer: mp3 };
}

async function openLibrary(page: Page) {
  await page.goto('/');
  const libraryTab = page.locator('#nav-tab-library');
  await expect.poll(async () => {
    if ((await libraryTab.getAttribute('aria-current')) !== 'page') {
      await libraryTab.click();
    }
    return libraryTab.getAttribute('aria-current');
  }, { timeout: 30_000, intervals: [100, 250, 500] }).toBe('page');
  await expect(page.getByRole('heading', { name: 'Audio Library' })).toBeVisible();
}

async function importAudioFiles(
  page: Page,
  files: ReturnType<typeof createWavFilePayload>[] | ReturnType<typeof createMp3FilePayload>[]
) {
  // The outgoing tab stays mounted during its transition, so scope this to the active Library screen.
  const libraryView = page.locator('#workspace-view-library');
  const fileInput = libraryView.locator('input[type="file"][accept*="audio/"]');
  await expect(fileInput).toHaveCount(1);
  await fileInput.setInputFiles(files);
  for (const file of files) {
    const title = file.name.replace(/\.[^.]+$/, '');
    await expect(libraryView.getByText(title, { exact: true }).first()).toBeVisible({ timeout: 20_000 });
  }
}

async function expectPressed(locator: Locator, pressed: boolean) {
  await expect(locator).toHaveAttribute('aria-pressed', String(pressed));
}

test.describe('critical playback and library flows', () => {
  const runtimeErrors: string[] = [];

  test.beforeEach(async ({ page }) => {
    runtimeErrors.length = 0;
    page.on('pageerror', (err) => {
      runtimeErrors.push(`pageerror: ${err.name}: ${err.message}`);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        runtimeErrors.push(`console.error: ${msg.text()}`);
      }
    });

    // Keep these UI tests deterministic across headless audio backends while
    // still exercising the app's playback state and keyboard integration.
    await page.addInitScript(() => {
      const playingMedia = new WeakSet<HTMLMediaElement>();
      Object.defineProperty(HTMLMediaElement.prototype, 'paused', {
        configurable: true,
        get() { return !playingMedia.has(this); },
      });
      Object.defineProperty(HTMLMediaElement.prototype, 'play', {
        configurable: true,
        value: function (this: HTMLMediaElement) {
          playingMedia.add(this);
          this.dispatchEvent(new Event('play'));
          return Promise.resolve();
        },
      });
      Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
        configurable: true,
        value: function (this: HTMLMediaElement) {
          playingMedia.delete(this);
          this.dispatchEvent(new Event('pause'));
        },
      });
    });
  });

  test.afterEach(async () => {
    expect(runtimeErrors, `Unexpected runtime/React errors:\n${runtimeErrors.join('\n')}`).toEqual([]);
  });

  test('boots cleanly across workspace views without React or console errors', async ({ page }) => {
    await page.goto('/');
    const skipBoot = page.getByRole('button', { name: /Skip boot transition/i });
    if (await skipBoot.isVisible().catch(() => false)) {
      await skipBoot.click();
    }
    for (const tabId of ['library', 'artists', 'playlists', 'ai_magic', 'tagging', 'drives', 'settings', 'home']) {
      const btn = page.locator(`#nav-tab-${tabId}`);
      await expect.poll(async () => {
        if ((await btn.getAttribute('aria-current')) !== 'page') {
          await btn.click();
        }
        return btn.getAttribute('aria-current');
      }, { timeout: 20_000, intervals: [100, 250, 500] }).toBe('page');
    }
  });

  test('toggles playback and handles Space and arrow seek shortcuts from the workspace', async ({ page }) => {
    await openLibrary(page);
    await importAudioFiles(page, [createWavFilePayload('e2e-keyboard-track.wav')]);
    await page.locator('[data-track-id]').filter({ hasText: 'e2e-keyboard-track' }).first().click();

    const playButton = page.locator('#btn-main-play-pause');
    await expectPressed(playButton, true);
    await playButton.click();
    await expectPressed(playButton, false);

    await page.locator('#center-workspace-scroll').click({ position: { x: 30, y: 30 } });
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[aria-label="Playback time"]')).toContainText('0:05');

    await page.keyboard.press('Space');
    await expectPressed(playButton, true);
    await page.keyboard.press('Space');
    await expectPressed(playButton, false);
  });

  test('opens the metadata editor with E, keeps text editing focused, and saves metadata', async ({ page }) => {
    await openLibrary(page);
    await importAudioFiles(page, [createMp3FilePayload('e2e-metadata-track.mp3')]);
    await page.locator('[data-track-id]').filter({ hasText: 'e2e-metadata-track' }).first().click();
    await expect(page.locator('#mini-audio-player')).toBeVisible();

    await page.locator('#center-workspace-scroll').click({ position: { x: 30, y: 30 } });
    await page.keyboard.press('e');

    const dialog = page.getByRole('dialog', { name: 'Edit Media Metadata' });
    const titleInput = page.locator('#meta-title-input');
    await expect(dialog).toBeVisible();
    await expect(titleInput).toBeFocused();
    const beforeTyping = await titleInput.inputValue();
    await page.keyboard.press('e');
    await expect(dialog).toBeVisible();
    await expect(titleInput).not.toHaveValue(beforeTyping);

    const currentTime = page.locator('[aria-label="Playback time"]');
    await page.keyboard.press('ArrowRight');
    await expect(currentTime).not.toContainText('0:05');

    await titleInput.fill('Saved metadata title');
    await page.getByRole('button', { name: /Save (Metadata|to File)/ }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Saved metadata title', { exact: true }).first()).toBeVisible();
  });

  test('reorders upcoming tracks directly and removes a row without playing it', async ({ page }) => {
    await openLibrary(page);
    await importAudioFiles(page, [
      createWavFilePayload('e2e-queue-alpha.wav'),
      createWavFilePayload('e2e-queue-bravo.wav'),
      createWavFilePayload('e2e-queue-charlie.wav'),
    ]);

    await page.locator('[data-track-id]').filter({ hasText: 'e2e-queue-alpha' }).first().click();
    await page.getByRole('button', { name: 'Toggle up next queue' }).click();
    const nextUp = page.getByRole('list', { name: 'Next up queue tracks' });
    await expect(nextUp.locator('[data-track-id]')).toHaveCount(2);

    const handles = nextUp.getByRole('button', { name: /^Reorder / });
    await expect(handles).toHaveCount(2);
    await expect(handles.first()).toHaveCSS('opacity', '0');
    await nextUp.locator('[data-track-id]').first().hover();
    await expect(handles.first()).toHaveCSS('opacity', '1');

    const before = await nextUp.locator('[data-track-id]').evaluateAll((rows) =>
      rows.map((row) => row.getAttribute('data-track-id'))
    );
    const first = await handles.nth(0).boundingBox();
    const second = await handles.nth(1).boundingBox();
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    await page.mouse.move(first!.x + first!.width / 2, first!.y + first!.height / 2);
    await page.mouse.down();
    await page.mouse.move(second!.x + second!.width / 2, second!.y + second!.height / 2, { steps: 8 });
    await page.mouse.up();

    await expect.poll(() => nextUp.locator('[data-track-id]').evaluateAll((rows) =>
      rows.map((row) => row.getAttribute('data-track-id'))
    )).not.toEqual(before);

    const afterPointerReorder = await nextUp.locator('[data-track-id]').evaluateAll((rows) =>
      rows.map((row) => row.getAttribute('data-track-id'))
    );
    const keyboardHandle = nextUp.getByRole('button', { name: /^Reorder / }).first();
    await keyboardHandle.focus();
    await expect(keyboardHandle).toHaveCSS('opacity', '1');
    await keyboardHandle.press('Space');
    await page.keyboard.press('ArrowDown');
    await keyboardHandle.press('Space');
    await expect.poll(() => nextUp.locator('[data-track-id]').evaluateAll((rows) =>
      rows.map((row) => row.getAttribute('data-track-id'))
    )).not.toEqual(afterPointerReorder);

    const removeButton = nextUp.getByRole('button', { name: 'Remove e2e-queue-bravo from queue' });
    const bravoRow = nextUp.locator('[data-track-id]').filter({ hasText: 'e2e-queue-bravo' });
    await removeButton.focus();
    await expect(removeButton).toHaveCSS('opacity', '1');
    await page.keyboard.press('Enter');
    await expect(bravoRow).toHaveCount(0);
    await expect(page.locator('#mini-audio-player')).toBeVisible();
  });
});
