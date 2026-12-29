import mngLogoEmblem from '../assets/images/mng_logo_emblem_1798547847241.jpg';
import mngHeroBanner from '../assets/images/mng_hero_banner_1798547848761.jpg';
import mngTicketSymphony from '../assets/images/mng_ticket_symphony_1798547848795.jpg';
import mngTicketStadium from '../assets/images/mng_ticket_stadium_1798547850287.jpg';
import mngTicketFestival from '../assets/images/mng_ticket_festival_1798547849544.jpg';
import mngTicketVipGala from '../assets/images/mng_ticket_vip_gala_1798547849387.jpg';
import { Ticket } from '../types';

export const MNG_MEDIA = {
  logo: mngLogoEmblem,
  heroBanner: mngHeroBanner,
  symphony: mngTicketSymphony,
  stadium: mngTicketStadium,
  festival: mngTicketFestival,
  vipGala: mngTicketVipGala
} as const;

/**
 * Returns the branded MNG MUSIC local artwork for any ticket card or modal,
 * replacing legacy external URLs without mutating stored database records.
 */
export function resolveTicketImage(ticket: Pick<Ticket, 'id' | 'category' | 'name' | 'image'>): string {
  const id = (ticket.id || '').toLowerCase();
  const cat = (ticket.category || '').toLowerCase();
  const name = (ticket.name || '').toLowerCase();

  if (id.includes('5000') || id.includes('8000') || id.includes('10000') || cat.includes('vip') || name.includes('gala') || name.includes('silk sonic')) {
    return MNG_MEDIA.vipGala;
  }
  if (cat.includes('festival') || name.includes('walker') || name.includes('edm') || id.includes('3000')) {
    return MNG_MEDIA.festival;
  }
  if (cat.includes('concert') || name.includes('stadium') || name.includes('tour') || id.includes('2000') || id.includes('2500') || id.includes('200')) {
    return MNG_MEDIA.stadium;
  }
  if (cat.includes('live') || name.includes('acoustic') || name.includes('mine') || id.includes('1500') || id.includes('1000')) {
    return MNG_MEDIA.vipGala;
  }
  if (cat.includes('music') || name.includes('piano') || name.includes('chloe') || id.includes('30') || id.includes('500')) {
    return MNG_MEDIA.symphony;
  }
  return MNG_MEDIA.heroBanner;
}

/**
 * Subtle visual accent grade per ticket tier for bespoke card identity
 * without duplicating identical frames.
 */
export function getTicketTierAccent(ticket: Pick<Ticket, 'category' | 'price'>): {
  label: string;
  imageClass: string;
} {
  const cat = (ticket.category || '').toLowerCase();
  if (cat.includes('international') || ticket.price >= 8000) {
    return { label: 'Royal Reserve', imageClass: 'brightness-[1.02] contrast-[1.06] saturate-[1.08]' };
  }
  if (cat.includes('vip') || ticket.price >= 5000) {
    return { label: 'VIP Suite', imageClass: 'contrast-[1.05] saturate-[1.05]' };
  }
  if (cat.includes('festival')) {
    return { label: 'Mainstage Pass', imageClass: 'brightness-[1.03] contrast-[1.05]' };
  }
  if (cat.includes('premium') || cat.includes('concert')) {
    return { label: 'Arena Box', imageClass: 'contrast-[1.04]' };
  }
  return { label: 'Session Pass', imageClass: 'contrast-[1.03]' };
}

/**
 * Safe avatar fallback that avoids broken external Unsplash images.
 */
export function resolveMemberAvatar(avatar?: string): string {
  if (!avatar || avatar.includes('unsplash.com') || avatar.includes('picsum.photos')) {
    return MNG_MEDIA.logo;
  }
  return avatar;
}
