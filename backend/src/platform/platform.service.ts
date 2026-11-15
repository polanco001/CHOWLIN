import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type FeatureFlags = {
  reviews: boolean;
  supportTickets: boolean;
  referrals: boolean;
  walletTopUp: boolean;
  pushNotifications: boolean;
  favouritesSync: boolean;
};

export type SupportDetails = {
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
  hours: string | null;
};

const CANCELLATION_REASONS = [
  { id: 'ordered_by_mistake', label: 'Ordered by mistake' },
  { id: 'wrong_address', label: 'Incorrect delivery address' },
  { id: 'no_longer_needed', label: 'No longer needed' },
  { id: 'other', label: 'Other' },
] as const;

@Injectable()
export class PlatformService {
  constructor(private readonly config: ConfigService) {}

  private flag(key: string, fallback = false): boolean {
    const raw = this.config.get<string>(key);
    if (raw === undefined || raw === null || raw === '') return fallback;
    return raw.trim().toLowerCase() === 'true';
  }

  private optional(key: string): string | null {
    const raw = this.config.get<string>(key);
    const value = raw?.trim();
    return value ? value : null;
  }

  getCancellationReasons() {
    return {
      success: true,
      data: { reasons: CANCELLATION_REASONS },
    };
  }

  getAppConfig() {
    const features: FeatureFlags = {
      // These stay false until the matching backend tables, functions and
      // provider integrations exist. The app reads these flags and never
      // invents availability on the device.
      reviews: this.flag('FEATURE_REVIEWS'),
      supportTickets: this.flag('FEATURE_SUPPORT_TICKETS'),
      referrals: this.flag('FEATURE_REFERRALS'),
      walletTopUp: this.flag('FEATURE_WALLET_TOPUP'),
      pushNotifications: this.flag('FEATURE_PUSH_NOTIFICATIONS'),
      favouritesSync: this.flag('FEATURE_FAVOURITES_SYNC'),
    };

    const support: SupportDetails = {
      email: this.optional('SUPPORT_EMAIL'),
      phone: this.optional('SUPPORT_PHONE'),
      whatsapp: this.optional('SUPPORT_WHATSAPP'),
      hours: this.optional('SUPPORT_HOURS'),
    };

    return {
      success: true,
      data: { features, support },
    };
  }
}
