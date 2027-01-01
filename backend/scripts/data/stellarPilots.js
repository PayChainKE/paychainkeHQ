// The ten Stellar Instaward pilot merchants. Every business and owner here is
// invented. Used by create-stellar-pilot-merchants.js and stellar-pilot-run.js.
export const PILOTS = [
  {
    slug: 'wanjiku-greens', businessName: 'Wanjiku Fresh Greens Ltd',
    first: 'Grace', other: 'Wanjiku', surname: 'Mwangi', businessType: 'Limited Liability Company (LLC)',
    county: 'Nairobi', area: 'Dagoretti North', ward: 'Kawangware', street: 'Naivasha Road', employees: '11-50',
    rule: { enabled: true, stellarSharePercent: 20 }, // keeps most of its float liquid
  },
  {
    slug: 'kilimani-brew', businessName: 'Kilimani Brew House',
    first: 'Daniel', other: 'Otieno', surname: 'Ouma', businessType: 'Limited Liability Company (LLC)',
    county: 'Nairobi', area: 'Dagoretti North', ward: 'Kilimani', street: 'Argwings Kodhek Road', employees: '11-50',
    rule: { enabled: true, stellarSharePercent: 50 },
  },
  {
    slug: 'pwani-fish', businessName: 'Pwani Fresh Fish Traders',
    first: 'Amina', other: 'Hassan', surname: 'Mwinyi', businessType: 'Partnership',
    county: 'Mombasa', area: 'Nyali', ward: 'Kongowea', street: 'Kongowea Market Road', employees: '1-10',
    rule: { enabled: true, stellarSharePercent: 80 }, // reserve-heavy
  },
  {
    slug: 'rift-dairy', businessName: 'Rift Valley Dairy Cooperative',
    first: 'Peter', other: 'Kiprono', surname: 'Rotich', businessType: 'Cooperative Society',
    county: 'Nakuru', area: 'Nakuru Town East', ward: 'Flamingo', street: 'Kenyatta Avenue', employees: '51-200',
    rule: { enabled: true, stellarSharePercent: 20 },
  },
  {
    slug: 'lakeside-hardware', businessName: 'Lakeside Hardware & Building Supplies',
    first: 'Lucy', other: 'Akinyi', surname: 'Odhiambo', businessType: 'Sole Proprietorship',
    county: 'Kisumu', area: 'Kisumu Central', ward: 'Kondele', street: 'Kondele Junction Road', employees: '1-10',
    rule: { enabled: false, stellarSharePercent: 0 }, // control account: rule off
  },
  {
    slug: 'thika-bakers', businessName: 'Thika Road Bakers',
    first: 'Joseph', other: 'Kamau', surname: 'Njoroge', businessType: 'Limited Liability Company (LLC)',
    county: 'Kiambu', area: 'Thika Town', ward: 'Township', street: 'Kwame Nkrumah Road', employees: '11-50',
    rule: { enabled: true, stellarSharePercent: 30 },
  },
  {
    slug: 'eldoret-agrovet', businessName: 'Eldoret Agrovet Supplies',
    first: 'Mercy', other: 'Jepkosgei', surname: 'Kiptoo', businessType: 'Sole Proprietorship',
    county: 'Uasin Gishu', area: 'Ainabkoi', ward: 'Kapsoya', street: 'Uganda Road', employees: '1-10',
    rule: { enabled: true, stellarSharePercent: 40 },
  },
  {
    slug: 'machakos-tailors', businessName: 'Machakos Uniform Tailors',
    first: 'Ruth', other: 'Mwende', surname: 'Mutua', businessType: 'Partnership',
    county: 'Machakos', area: 'Machakos Town', ward: 'Machakos Central', street: 'Syokimau Road', employees: '11-50',
    rule: { enabled: true, stellarSharePercent: 60 },
  },
  {
    slug: 'nyeri-coffee', businessName: 'Nyeri Hills Coffee Traders',
    first: 'Samuel', other: 'Gitonga', surname: 'Wachira', businessType: 'Limited Liability Company (LLC)',
    county: 'Nyeri', area: 'Nyeri Town', ward: 'Rware', street: 'Kimathi Way', employees: '11-50',
    rule: { enabled: true, stellarSharePercent: 70 }, // imports equipment, so wants dollars
  },
  {
    slug: 'kisii-phones', businessName: 'Kisii Phone & Repair Centre',
    first: 'Brian', other: 'Nyakundi', surname: 'Ondieki', businessType: 'Sole Proprietorship',
    county: 'Kisii', area: 'Nyaribari Chache', ward: 'Kisii Central', street: 'Hospital Road', employees: '1-10',
    rule: { enabled: true, stellarSharePercent: 10 },
  },
];
