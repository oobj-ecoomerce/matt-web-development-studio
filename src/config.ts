// Single place to change business details. Swap the placeholders before launch.
export const site = {
  name: 'Shopfront Studio',          // placeholder: replace with the real business name
  email: 'hello@example.com.au',     // placeholder
  phone: '',                         // optional, e.g. '07 5555 0000'. Shown in footer and contact if set
  // Contact form endpoint (Formspree, Web3Forms, etc). Leave empty to fall back to a mailto: link.
  formAction: '',
  founder: 'Matthew de Marillac',
  locality: 'Gold Coast',
  region: 'QLD',
  country: 'AU',
  areas: [
    { slug: 'gold-coast', name: 'Gold Coast' },
    { slug: 'brisbane', name: 'Brisbane' },
    { slug: 'gold-coast-hinterland', name: 'Gold Coast Hinterland' },
  ],
};
