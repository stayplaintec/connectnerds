// Phase 2 static content. Phase 7 moves this into the CMS (cms_pages) with versioning.
export interface Section { heading: string; body: string[] }
export interface Page { title: string; intro: string; sections: Section[] }

export const PAGES: Record<string, Page> = {
  about: {
    title: 'About ConnectNerds',
    intro: 'ConnectNerds is a freelance marketplace built for African talent and the employers who want to work with them.',
    sections: [
      { heading: 'What we are building', body: ['Every project has a fixed price in US dollars, agreed before work starts. There are no hourly rates and no time tracking.', 'Freelancers are checked on video before they appear in search, so employers can see who they are hiring.'] }
    ]
  },
  'how-it-works': {
    title: 'How ConnectNerds works',
    intro: 'Work moves through four stages. The same steps apply to employers and freelancers.',
    sections: [
      { heading: 'Employers', body: ['Create an account and complete verification. Post a job with a fixed USD budget, a deadline and the skills you need. Review proposals and agree milestones.'] },
      { heading: 'Freelancers', body: ['Create an account, record your verification video, and complete your profile with skills and a short bio. Browse jobs that match your skills and send proposals.'] },
      { heading: 'Milestones and payment', body: ['Each project is split into milestones with their own USD amount. When you approve a milestone, the freelancer is paid and the platform fee is deducted.'] }
    ]
  },
  safety: {
    title: 'Safety and payment protection',
    intro: 'How we try to keep both sides safe.',
    sections: [
      { heading: 'Identity checks', body: ['Freelancers record a short video stating their name, country and skills. Our team reviews it before the profile is listed. Verification files are stored privately and shown only to authorised reviewers.'] },
      { heading: 'Fixed prices and milestones', body: ['Prices are agreed up front in USD and delivered in milestones, so neither side is surprised by the cost.'] },
      { heading: 'Reporting a problem', body: ['If something looks wrong, contact support. Our team can review accounts and jobs and suspend them where needed.'] }
    ]
  },
  faqs: {
    title: 'Frequently asked questions',
    intro: 'Short answers to the questions we hear most.',
    sections: [
      { heading: 'Is pricing hourly?', body: ['No. Every job has one fixed price in USD.'] },
      { heading: 'Who can be a freelancer?', body: ['Freelancers must be based in an African country and pass video verification.'] },
      { heading: 'Who can hire?', body: ['Employers can be based anywhere. They also complete verification before publishing jobs.'] },
      { heading: 'What are Bytes?', body: ['Bytes are credits used to send proposals and invitations. New verified users receive free Bytes once.'] }
    ]
  }
};
