export const site = {
  name: 'Tirth Shroff',
  title: 'Tirth Shroff',
  description:
    'Tirth Shroff — Forward Deployed Engineer at C3.ai building full-stack and GenAI-powered solutions for Fortune 500 industrial and energy customers.',
  tagline: 'Forward Deployed Engineer - Full-Stack Builder - Technical Lead',

  social: {
    github: 'https://github.com/tirth2801',
    linkedin: 'https://www.linkedin.com/in/shrofftirth/',
  },

  about: {
    bioParagraphs: [
      "I'm a Forward Deployed Engineer at C3.ai in Chicago, where I build data ingestion pipelines, full-stack applications, and GenAI-powered solutions for Fortune 500 industrial and energy customers.",
      "Over the past four years I've led customer engagements end-to-end, built reusable integration patterns adopted company-wide, and mentored engineers at every level. I care about turning one-off delivery work into lasting, reusable infrastructure, and shipping things that actually get used.",
    ],
    image: 'avatar.jpg',
  },

  education: {
    school: 'Virginia Tech',
    dates: "AUG'18 - MAY'22",
    yearRange: '2018–2022',
    degree: 'B.S. in Computer Science with a minor in Mathematics',
    gradImage: 'vt-grad.jpg',
    resumePath: 'resume/Tirth26_fde.pdf',
  },

  // Both values are public. The address messages go to is a secret on the Worker
  // (workers/contact) and must never appear in this repo.
  contactForm: {
    endpoint: 'https://api.tirthshroff.com/contact',
    turnstileSiteKey: '0x4AAAAAAHEuZ-9RY9S6sXJ2',
  },

  githubReposUrl: 'https://github.com/tirth2801?tab=repositories',
  copyrightYear: 2026,
};
