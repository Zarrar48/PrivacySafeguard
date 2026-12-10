export interface InstallGuide {
  device: string;
  steps: string[];
}

const IOS: InstallGuide = {
  device: 'iPhone or iPad',
  steps: [
    'Open this page in Safari.',
    'Tap the Share button.',
    'Choose Add to Home Screen, then tap Add.',
  ],
};

const ANDROID_CHROME: InstallGuide = {
  device: 'Android',
  steps: [
    'Open the Chrome menu (three dots).',
    'Choose Install app or Add to Home screen.',
    'Confirm with Install.',
  ],
};

const ANDROID_SAMSUNG: InstallGuide = {
  device: 'Android with Samsung Internet',
  steps: ['Open the menu.', 'Choose Add page to, then Home screen.'],
};

const ANDROID_FIREFOX: InstallGuide = {
  device: 'Android with Firefox',
  steps: ['Open the menu (three dots).', 'Choose Install or Add to Home screen.'],
};

const MAC_SAFARI: InstallGuide = {
  device: 'Mac with Safari',
  steps: ['In the menu bar, choose File, then Add to Dock.', 'Click Add.'],
};

const EDGE: InstallGuide = {
  device: 'Computer with Microsoft Edge',
  steps: [
    'Open the Edge menu (three dots).',
    'Choose Apps, then Install this site as an app.',
    'Click Install.',
  ],
};

const CHROME: InstallGuide = {
  device: 'Computer with Chrome',
  steps: [
    'Click the install icon at the right end of the address bar.',
    'Or open the Chrome menu, choose Cast, save and share, then Install page as app.',
    'Click Install.',
  ],
};

const FIREFOX: InstallGuide = {
  device: 'Computer with Firefox',
  steps: [
    'If Firefox shows no install option, open this page in Chrome, Edge or Safari.',
    'Then follow the install steps for that browser.',
  ],
};

const OTHER: InstallGuide = {
  device: 'This device',
  steps: ['Open the browser menu.', 'Choose Install, Add to Home Screen or Add to Dock.'],
};

export function installGuide(userAgent: string, touchPoints = 0): InstallGuide {
  const mac = /Macintosh|Mac OS X/i.test(userAgent);
  if (/iPhone|iPad|iPod/i.test(userAgent) || (mac && touchPoints > 1)) return IOS;
  if (/Android/i.test(userAgent)) {
    if (/SamsungBrowser/i.test(userAgent)) return ANDROID_SAMSUNG;
    if (/Firefox/i.test(userAgent)) return ANDROID_FIREFOX;
    return ANDROID_CHROME;
  }
  if (/Firefox/i.test(userAgent)) return FIREFOX;
  if (/Edg\//i.test(userAgent)) return EDGE;
  if (/Chrome|Chromium|CriOS/i.test(userAgent)) return CHROME;
  if (mac && /Safari/i.test(userAgent)) return MAC_SAFARI;
  return OTHER;
}
