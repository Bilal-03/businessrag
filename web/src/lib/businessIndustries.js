export const INDUSTRY_OPTIONS = [
  { code: 'food_beverage', label: 'Food & Beverage' },
  { code: 'technology_it', label: 'Technology/IT' },
  { code: 'healthcare', label: 'Healthcare' },
  { code: 'education', label: 'Education' },
  { code: 'manufacturing', label: 'Manufacturing' },
  { code: 'retail_ecommerce', label: 'Retail & E-Commerce' },
  { code: 'consulting_services', label: 'Consulting/Services' },
  { code: 'real_estate', label: 'Real Estate' },
  { code: 'finance', label: 'Finance' },
  { code: 'other', label: 'Other' },
];

export const INDUSTRY_CODE_BY_LABEL = Object.fromEntries(INDUSTRY_OPTIONS.map(option => [option.label, option.code]));
export const INDUSTRY_LABEL_BY_CODE = Object.fromEntries(INDUSTRY_OPTIONS.map(option => [option.code, option.label]));
