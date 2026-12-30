// ─────────────────────────────────────────────────────────────
//  Edit this file to update the site. No other file needs to change.
//  Anything marked "to be announced" is a placeholder — replace it with the real thing.
// ─────────────────────────────────────────────────────────────

export const links = {
  youtube: 'https://www.youtube.com/@thefoundermafia',
  spotify: '',      // e.g. 'https://open.spotify.com/show/...'
  instagram: 'https://www.instagram.com/thefoundermafia_/',
  x: 'https://x.com/thefoundermafia',
  linkedin: 'https://www.linkedin.com/company/145557183/',
  whatsapp: '',     // community invite link
  trailer: '',      // YouTube link to the show trailer (opens when the TV is clicked)
  trailerVideo: 'media/intro-720.mp4', // intro video that loops inside the TV, e.g. 'media/intro.mp4' (MP4, muted, no audio needed)
  startupitch: 'https://startupitch.in', // Community page "Join" button
  contactEmail: '', // shown on the site for guest pitches, e.g. 'hello@yourdomain.in'
};

// Enter the Mafia: the pitch form sends people here to pay after they fill it in.
export const payment = {
  razorpayLink: '', // your Razorpay payment page / payment link, e.g. 'https://rzp.io/l/thefoundermafia'
  amount: '',       // shown in the note above the button, e.g. '₹4,999'. Leave empty to show "a one-time fee".
};

// Footer line on every page.
export const company = 'A&V Venture House Pvt. Ltd.';

// Book a seat: young founders sit in the audience at a live recording.
// Every booking (and every guest pitch) is saved to the Google Sheet "The Founder Mafia — Bookings & Pitches".
// `endpoint` is the Web app URL from backend/apps-script.gs (see the steps at the top of that file).
// Payments run through Razorpay Checkout via that same backend. The Razorpay keys live ONLY in the
// Apps Script's Script Properties — never put RAZORPAY_KEY_SECRET in this file (it is public on GitHub).
export const booking = {
  endpoint: 'https://script.google.com/macros/s/AKfycbygL9iljUvXrUfY-F9o8Pf0MDRqX66mnPdTqQgSqCdcSrW7AZUYcLc_uE56tBk_RbpaAw/exec',            // e.g. 'https://script.google.com/macros/s/AKfy…/exec'
  price: 999,              // ₹ one-time TFM Community membership
  event: 'TFM Community membership + Ideathon',
  date: 'To be announced',
  venue: 'To be announced',
  capacity: 0,             // total seats; 0 hides the "seats left" counter
};

// TFM Startup Conclave: the registration portal at /conclave (the page the QR code opens).
// If you change a price, change it in backend/apps-script.gs → CONCLAVE_PRICES too: the server decides what is charged.
export const conclave = {
  name: 'TFM Startup Conclave 2027',
  date: '30 January 2027',
  city: 'Hyderabad',
  venue: '',               // fill in when confirmed; it then appears on every pass
  opens: '4 January',      // registrations are closed and the page shows this date. Set to '' to open them (it does not open by itself)
  prices: { attendee: 499, vip: 2999, startup: 10000, food: 10000, pitch: 8000 },
};

// Is the guest pitch form open? Set to false to show "Applications closed".
export const applicationsOpen = true;

// "The road to Season 01" timeline on the home page.
export const season = {
  name: 'Season 01',
  steps: [
    { when: 'To be announced', what: 'Seat bookings open' },
    { when: 'To be announced', what: 'Shortlist announced' },
    { when: 'To be announced', what: 'Pre-calls with every shortlisted founder' },
    { when: 'To be announced', what: 'Recording week at the table' },
    { when: 'To be announced', what: 'Season 01 premieres' },
  ],
};

// "Who you sit with matters". The first entry is the host.
// `photo` is a path to a portrait, e.g. 'media/host.jpg' (a tall photo, roughly 3:4, works best).
// Empty names show as a reserved seat.
export const table = [
  { name: 'Phanindra Aarav', role: 'Founder & Host', photo: 'media/phanindra-aarav.jpg', note: 'Runs the table and asks the questions founders usually only hear off-mic.' },
  { name: '', role: 'Founder & CEO', photo: '', note: 'A founder and CEO who has built and scaled a company in India.' },
  { name: '', role: 'Investor seat', photo: '', note: 'Someone who has written the cheques our guests talk about.' },
];

// Episode tracks. Each episode below names one of these keys.
export const tracks = {
  story: { suit: '♠', name: 'Story', sub: 'Brand & consumer', text: 'Founders building products, brands and stories for the Indian consumer.' },
  speed: { suit: '♥', name: 'Speed', sub: 'AI & technology', text: 'Builders using technology to decide faster and ship faster.' },
  spine: { suit: '♦', name: 'Spine', sub: 'Scale & operations', text: 'The unglamorous part: capital, hiring, operations and the systems that hold a company up.' },
};

// Newest first. Leave `url` empty to show "Coming soon".
export const episodes = [
  { number: 4, guest: 'To be announced', company: '—', title: 'Building a startup from a Tier-2 city', track: 'spine', url: '' },
  { number: 3, guest: 'To be announced', company: '—', title: 'When to kill a product you love', track: 'story', url: '' },
  { number: 2, guest: 'To be announced', company: '—', title: 'Hiring your first ten people', track: 'spine', url: '' },
  { number: 1, guest: 'To be announced', company: '—', title: 'The first cheque: how a seed round actually comes together', track: 'speed', url: '' },
];

// Community page.
export const meetups = [
  { when: 'Date to be announced', where: 'City to be announced', what: 'Live recording with an audience' },
  { when: 'Date to be announced', where: 'Online', what: 'Ask the guest: open Q&A after an episode drops' },
];

// Enter the Mafia page.
export const faqs = [
  { q: 'Who can book a seat?', a: 'Young founders, students and builders who want to hear how companies really get built. One seat is for one person.' },
  { q: 'How do I register for the Ideathon?', a: 'Join the TFM community. Every member who completes the ₹999 membership is registered for the Ideathon automatically — there is no separate form. Dates and time will be announced here and shared with members.' },
  { q: 'What does the ₹999 membership include?', a: 'Membership of The Founder Mafia community. It is a one-time fee that gives you a seat at our live recordings — where you hear the host and the guest talk it through and ask your own question — and a place among the founders, guests and members around the table.' },
  { q: 'When do I get the date and venue?', a: 'Every confirmed seat gets the date and venue by email before the recording.' },
  { q: 'How do I pay?', a: 'Register with your details first. Then pay the one-time ₹999 membership fee securely through Razorpay to confirm it.' },
  { q: 'Can I bring a friend?', a: 'Yes — ask them to book their own seat, so their name is on the list too.' },
  { q: 'Is the recording on the record?', a: 'Yes. What is said in the room may go out in the episode, so come ready to listen and ask.' },
]

// Shown in the footer as "Last update".
export const lastUpdate = '30 Dec 2026';

// About Us page: the team. Add one entry per person.
// `photo` is optional, e.g. 'media/team-ravi.jpg'. Without one, the card shows their initials.
// `bio` shows on the card; optional `about` opens under it with "Read more".
export const team = [
  {
    name: 'Phanindra Aarav', role: 'Founder & Host', photo: 'media/phanindra-aarav-2.jpg',
    bio: 'Founder of A&V Venture House and host of The Founder Mafia.',
    about: 'A second-time founder, named among the top 15 inspiring entrepreneurs of 2025 and awarded Emerging Startup of the Year by Jonty Rhodes. He sits across the table from founders and asks the questions they usually only hear off-mic.',
    links: [['LinkedIn', 'https://www.linkedin.com/in/phanindra-aarav-k-investment-banker-850492216/'], ['Wiki', 'https://in-wikipedia.info/Phanindra_Aarav_K']],
  },
  {
    name: 'Vamshi Mallam', role: 'Co-founder', photo: 'media/vamshi-mallam-2.jpg',
    bio: 'From wealth management to building businesses.',
    about: 'Understanding money was the beginning. Understanding business became the next chapter. With a background in wealth management, I now focus on entrepreneurship, business development, and creating value from opportunities.',
    links: [['LinkedIn', 'https://www.linkedin.com/in/vamshimallam/']],
  },
  { name: 'Jashwanth Chowhan', role: 'Creative Lead', bio: 'Shapes how the show looks, sounds and lands online.', photo: 'media/jashwanth-chowhan-2.jpg', links: [['LinkedIn', 'https://www.linkedin.com/in/jashwanth-chowhan-312934289/']] },
  { name: 'Arjun Sabavath', role: 'Core team', bio: '', photo: 'media/arjun-sabavath.jpg' },
];
