export type FooterLink = {
  title: string;
  href: string;
  external?: boolean;
};

export type FooterGroup = {
  title: string;
  links: FooterLink[];
};

export type FooterSocial = {
  title: string;
  href: string;
  icon: 'x.com' | 'github' | 'linkedin';
};

// One entry per column; a column can stack several groups
export const footerColumns: FooterGroup[][] = [
  [
    {
      title: 'Product',
      links: [
        {title: 'Vendor Portal', href: '/docs/vendor-portal/'},
        {title: 'Customer Portal', href: '/docs/platform/customer-portal/'},
        {title: 'Registry', href: '/docs/registry/'},
        {title: 'Pricing', href: '/pricing/'},
      ],
    },
  ],
  [
    {
      title: 'Resources',
      links: [
        {title: 'Blog', href: '/blog/'},
        {title: 'Case Studies', href: '/case-studies/'},
        {title: 'White Paper', href: '/white-paper/building-blocks/'},
        {title: 'Glossary', href: '/glossary/'},
        {title: 'Cyber Resilience Act', href: '/cyber-resilience-act/'},
        {title: 'Changelog', href: '/changelog/'},
      ],
    },
  ],
  [
    {
      title: 'Compare',
      links: [
        {title: 'Distr vs Replicated', href: '/compare/replicated/'},
        {title: 'Distr vs Nuon', href: '/compare/nuon/'},
      ],
    },
  ],
  [
    {
      title: 'Company',
      links: [
        {title: 'About', href: '/about/'},
        {
          title: 'Careers',
          href: 'https://www.workatastartup.com/companies/glasskube',
          external: true,
        },
        {title: 'Contact', href: '/contact/'},
        {
          title: 'Community forum',
          href: 'https://github.com/distr-sh/distr/discussions',
          external: true,
        },
        {title: 'Privacy Policy', href: '/privacy-policy/'},
      ],
    },
  ],
  [
    {
      title: 'Partner',
      links: [
        {
          title: 'Y Combinator',
          href: 'https://www.ycombinator.com/companies/glasskube',
          external: true,
        },
      ],
    },
    {
      title: 'Status',
      links: [
        {
          title: 'distrstatus.com',
          href: 'https://distrstatus.com/',
          external: true,
        },
      ],
    },
  ],
];

export const footerSocials: FooterSocial[] = [
  {title: 'X (Twitter)', href: 'https://x.com/glasskube', icon: 'x.com'},
  {title: 'GitHub', href: 'https://github.com/distr-sh/distr', icon: 'github'},
  {
    title: 'LinkedIn',
    href: 'https://linkedin.com/company/glasskube',
    icon: 'linkedin',
  },
];
