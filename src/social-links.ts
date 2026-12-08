import { computed, Injectable, signal } from '@angular/core';

export const socialPlatforms = [
  { key: 'facebook', label: 'Facebook' },
  { key: 'instagram', label: 'Instagram' },
  { key: 'youtube', label: 'YouTube' },
  { key: 'twitter', label: 'X (Twitter)' },
  { key: 'linkedin', label: 'LinkedIn' },
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'telegram', label: 'Telegram' },
  { key: 'tiktok', label: 'TikTok' },
  { key: 'snapchat', label: 'Snapchat' },
];

@Injectable({ providedIn: 'root' })
export class SocialLinks {
  private readonly urls = signal<Record<string, string> | null>(null);
  readonly links = computed(() => socialPlatforms
    .map(platform => ({ ...platform, url: this.urls()?.[platform.key] }))
    .filter(platform => platform.url));

  async load(): Promise<void> {
    try {
      const response = await fetch('/api/social');
      if (!response.ok) return;
      const urls = await response.json();
      if (this.urls() === null) this.setFromProfile(urls);
    } catch {
      // Keep the footer usable if its optional links cannot load.
    }
  }

  setFromProfile(profile: Record<string, string>): void {
    this.urls.set(Object.fromEntries(socialPlatforms.map(({ key }) => [key, profile[key] ?? ''])));
  }
}
