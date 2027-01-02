import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

// [width, left offset from centre, top] in px — copied from the Figma image frames so crops match the design.
const crop = z.tuple([z.number(), z.number(), z.number()]).optional();

const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog' }),
  schema: z.object({
    title: z.string(),                 // title on the article page
    cardTitle: z.string().optional(),  // title on the blog card (defaults to title)
    summary: z.string(),               // card description
    intro: z.string().optional(),      // lead paragraph under the article title
    date: z.coerce.date(),
    author: z.string().default('nwamaka'),
    readingTime: z.string().optional(),
    image: z.string().optional(),
    imageAlt: z.string().default(''),
    cropCard: crop, cropCardMobile: crop, cropHero: crop,
    order: z.number().default(0),
    draft: z.boolean().default(false),   // drafts are kept out of the site until you untick this
    updated: z.coerce.date().optional(),
  }),
});

const fieldlog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/fieldlog' }),
  schema: z.object({
    name: z.string(),
    scientific: z.string(),
    // the names people call it at home — Igbo first, then any others (Yoruba, Hausa, …)
    localNames: z.array(z.object({
      lang: z.string(),                 // e.g. "igbo"
      name: z.string(),
      meaning: z.string().optional(),   // what the name means, if it says something
      where: z.string().optional(),     // where it's said, e.g. "Awka", "Nsukka" — names change town to town
    })).default([]),
    // something people sing or say about it, with the words in their own language and in English
    lore: z.object({ intro: z.string().optional(), lang: z.string().default('ig'), words: z.string(), english: z.string().optional() }).optional(),
    // every time I've seen it — newest or oldest first, the page sorts them
    sightings: z.array(z.object({
      // a full date, or just the month ("2026-08") when the day isn't remembered
      date: z.union([z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), z.coerce.date()]),
      time: z.string().optional(),
      place: z.string(),                // short name, shown on the fieldlog card
      placeDetail: z.string().optional(),
      state: z.string(),
      coordinates: z.string().optional(), // kept private — never shown on the site
      note: z.string().optional(),
    }).transform((s) => ({ ...s, date: new Date(s.date), monthOnly: typeof s.date === 'string' }))).min(1),
    photos: z.array(z.object({ src: z.string(), label: z.string().optional(), alt: z.string().optional(), focus: z.string().optional() /* which part shows when the frame trims the photo, e.g. "50% 80%" */, focusPhone: z.string().optional() /* same, on phones, where the frame is taller */, bird: z.string().optional() /* where the bird is in the whole photo, e.g. "26% 80%": the eye in the sound videos looks there */, focusCard: z.string().optional() /* same, for the list card, if it needs its own */ })).default([]),
    sounds: z.array(z.object({ label: z.string(), place: z.string().optional() /* where it was recorded */, src: z.string().optional(), pitch: z.string().optional() /* how high the bird sings, in Hz, e.g. "900-6000": helps the eye in the sound videos hear a low or faint bird */, duration: z.string().optional() })).default([]),
    // a short guide to the bird — what people search for (shown under "about the bird", and read by Google)
    summary: z.string().optional(),     // one line for search results and link previews
    family: z.string().optional(),
    identify: z.string().optional(),    // how to recognise it
    voice: z.string().optional(),       // what it sounds like
    where: z.string().optional(),       // where & when to see it in Nigeria
    // what a reader can do for the bird; any part left blank stays off the page
    help: z.string().optional(),        // how to help it
    threats: z.string().optional(),     // what threatens it
    trend: z.string().optional(),       // how it's doing
    trendLink: z.string().url().optional(), // its BirdLife page, which holds the Red List assessment
  }).transform((d) => {
    const sightings = [...d.sightings].sort((x, y) => y.date.valueOf() - x.date.valueOf() || (y.time ?? '').localeCompare(x.time ?? ''));   // newest first, later in the day first
    const last = sightings[0], first = sightings.at(-1)!;
    return { ...d, sightings, seen: last.date, seenMonthOnly: last.monthOnly, place: last.place, state: last.state, firstSeen: first.date, firstMonthOnly: first.monthOnly, timesSeen: sightings.length };
  }),
});

export const collections = { blog, fieldlog };
