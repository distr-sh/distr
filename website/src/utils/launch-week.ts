// Glasskube held Launch Weeks 1 and 2 (2024), Distr its first, unnumbered one in May 2025.
export const edition = 2;
export const editionTitle = `Distr Launch Week ${edition}`;
export const dateRangeLabel = 'January 11 to 15, 2027';

// While false, the pages carry noindex and stay out of the site search. Remove /launch-week/ from
// the sitemap exclusions in astro.config.mjs together with this.
export const isAnnounced = false;

export const launchWeekPath = `/launch-week/${edition}/`;
export const dayPath = (day: number) => `${launchWeekPath}day-${day}/`;

// A day unlocks when a build runs on or after its date, so the site has to be rebuilt every
// morning of the week. The dev server shows every post, but keeps the cards on the real date.
export const isLive = (date: Date) => date <= new Date();
export const isPublished = (date: Date) => import.meta.env.DEV || isLive(date);

// The announcement bar above the site header shows from the announcement until a week after the
// last day. The dev server shows it before the announcement as well.
export const isAnnouncementBarShown = () =>
  (import.meta.env.DEV || isAnnounced) &&
  new Date() < new Date(days[days.length - 1].date.valueOf() + 7 * 86_400_000);

export interface LaunchDay {
  day: number;
  weekday: string;
  date: Date;
  dateLabel: string;
  teaser: string;
  // Rendered only once the day is live, so nothing unshipped reaches the HTML before its day.
  title: string;
  promise: string;
}

export const days: LaunchDay[] = [
  {
    day: 1,
    weekday: 'Monday',
    date: new Date('2027-01-11T00:00:00Z'),
    dateLabel: 'Jan 11',
    teaser: "AI agents meet your customers' infrastructure.",
    title: 'Ship self-hosted AI agents',
    promise:
      "Into your customers' infrastructure: your coding agent packages, delivers, licenses and operates the self-hosted edition of your AI agent with Distr and the Distr skill.",
  },
  {
    day: 2,
    weekday: 'Tuesday',
    date: new Date('2027-01-12T00:00:00Z'),
    dateLabel: 'Jan 12',
    teaser: 'Customer clouds, managed from Distr.',
    title: 'BYOC with Infra Controllers',
    promise:
      'Manage the infrastructure in the cloud accounts of your customers as well as the applications that run on it, each with its own lifecycle.',
  },
  {
    day: 3,
    weekday: 'Wednesday',
    date: new Date('2027-01-13T00:00:00Z'),
    dateLabel: 'Jan 13',
    teaser: 'Support for environments you cannot log into.',
    title: 'Debug customer environments without SSH',
    promise:
      'Find out what is wrong in a customer environment through logs, metrics and support bundles, on your own or with your coding agent.',
  },
  {
    day: 4,
    weekday: 'Thursday',
    date: new Date('2027-01-14T00:00:00Z'),
    dateLabel: 'Jan 14',
    teaser: 'Vulnerabilities and the customers they affect.',
    title: 'Security advisories',
    promise:
      'Show customers which versions a CVE affects, publish the patched versions and guide them to the update.',
  },
  {
    day: 5,
    weekday: 'Friday',
    date: new Date('2027-01-15T00:00:00Z'),
    dateLabel: 'Jan 15',
    teaser: 'A fresh look at everyday work in Distr.',
    title: 'The new Distr experience',
    promise:
      'A new home page, one page per customer, one list of all deployments, a keyboard command palette and one history across your customers.',
  },
];
