// The words a business starts its website from (ROADMAP Stage 2 item 29, Q3): Kd's own list for each kind of business
// (2026-12-10, "these wording will be just suggestion business can edit change them"), each one a finished sentence the
// business picks and then changes as it likes. A line is `[with the town, without it]` where the town is in it; one with
// no second form is offered only when the business has a town. `{name}` is the business's own name. The first of each is
// the one a new website starts with (Kd's "Recommended default selections").

const WORDS = {
  gym: {
    headlines: [
      ['A fully equipped gym in {town}', 'A fully equipped gym'],
      'Professional gym facilities for every fitness level',
      ['Your space for strength and fitness in {town}', 'Your space for strength and fitness'],
      ['A dedicated training facility for {town} members'],
    ],
    about: [
      [
        "We provide a well-equipped training environment in {town}, with facilities for strength training, cardio and coached classes. Whether you're starting out or keeping up an established routine, we have memberships to suit the way you train.",
        "We provide a well-equipped training environment, with facilities for strength training, cardio and coached classes. Whether you're starting out or keeping up an established routine, we have memberships to suit the way you train.",
      ],
      [
        "We're a professionally equipped gym serving the {town} community. Our facilities cover free weights, resistance machines and cardio, with membership options designed around different training schedules.",
        "We're a professionally equipped gym serving our local community. Our facilities cover free weights, resistance machines and cardio, with membership options designed around different training schedules.",
      ],
      'At {name}, we bring together quality training facilities, experienced support and a welcoming environment. Members have full use of the gym floor, with an induction and personal training available to help them get started.',
    ],
  },
  studio: {
    headlines: [
      ['A dedicated fitness studio in {town}', 'A dedicated fitness studio'],
      ['Small-group fitness training in {town}', 'Small-group fitness training'],
      'Instructor-led fitness classes for every level',
      ['Structured group training for {town} members'],
    ],
    about: [
      [
        'We offer instructor-led group fitness classes in {town}, from strength and conditioning to high-intensity sessions. Our classes are designed for every experience level, with a structured timetable and flexible class passes.',
        'We offer instructor-led group fitness classes, from strength and conditioning to high-intensity sessions. Our classes are designed for every experience level, with a structured timetable and flexible class passes.',
      ],
      'We bring together expert coaching, structured programming and a dedicated training space. Our timetable has classes for beginners, intermediate and advanced members, led by our coaching team.',
      'At {name}, we deliver fitness training in a focused group environment. With classes throughout the week, we offer memberships and class packages that make regular training easy to plan.',
    ],
  },
  crossfit_box: {
    headlines: [
      ['A dedicated CrossFit box in {town}', 'A dedicated CrossFit box'],
      ['Coach-led CrossFit training in {town}', 'Coach-led CrossFit training'],
      'Structured CrossFit classes for every level',
      ['CrossFit training for {town} athletes'],
    ],
    about: [
      [
        'We provide structured CrossFit training in {town}, combining strength work, conditioning and skill-based sessions. Our coaches work with members at every experience level, with an introductory programme for those new to CrossFit.',
        'We provide structured CrossFit training, combining strength work, conditioning and skill-based sessions. Our coaches work with members at every experience level, with an introductory programme for those new to CrossFit.',
      ],
      'At {name}, we deliver coach-led CrossFit sessions built around consistent, well-planned programming. Our members have structured workouts, dedicated coaching and a training environment focused on good movement standards.',
      [
        "We're a CrossFit training facility serving {town} and the surrounding area. Our programme includes strength, conditioning and gymnastics, with classes throughout the week and memberships to suit your schedule.",
        "We're a CrossFit training facility serving our local area. Our programme includes strength, conditioning and gymnastics, with classes throughout the week and memberships to suit your schedule.",
      ],
    ],
  },
  yoga_studio: {
    headlines: [
      ['A dedicated yoga studio in {town}', 'A dedicated yoga studio'],
      'Yoga classes for every experience level',
      'A space for yoga and mindful movement',
      ['Traditional and contemporary yoga in {town}', 'Traditional and contemporary yoga'],
    ],
    about: [
      [
        'We offer a range of yoga classes in {town}, including Hatha, Vinyasa and Yin. Our experienced teachers guide students through each practice, with sessions for beginners and experienced students alike.',
        'We offer a range of yoga classes, including Hatha, Vinyasa and Yin. Our experienced teachers guide students through each practice, with sessions for beginners and experienced students alike.',
      ],
      'At {name}, we provide a dedicated space for yoga practice and mindful movement. Our timetable includes a range of yoga styles, with group classes and private sessions throughout the week.',
      "We bring together experienced yoga teachers, considered instruction and a welcoming studio. Whether you're new to yoga or have an established practice, our classes suit different interests and experience levels.",
    ],
  },
  pilates_studio: {
    headlines: [
      ['A dedicated Pilates studio in {town}', 'A dedicated Pilates studio'],
      ['Mat and reformer Pilates in {town}', 'Mat and reformer Pilates'],
      'Professional Pilates classes for every level',
      ['Personalised Pilates instruction in {town}', 'Personalised Pilates instruction'],
    ],
    about: [
      [
        'We specialise in mat and reformer Pilates at our studio in {town}. Our classes are led by qualified instructors and are available in group and private formats for every experience level.',
        'We specialise in mat and reformer Pilates at our studio. Our classes are led by qualified instructors and are available in group and private formats for every experience level.',
      ],
      'At {name}, we offer structured Pilates classes in a dedicated studio. Our programme includes mat, reformer and specialist sessions, guided by experienced instructors.',
      [
        'We provide Pilates instruction for people of all ages and abilities in {town}. From introductory sessions to advanced classes, our timetable offers a range of formats to suit different preferences and experience levels.',
        'We provide Pilates instruction for people of all ages and abilities. From introductory sessions to advanced classes, our timetable offers a range of formats to suit different preferences and experience levels.',
      ],
    ],
  },
  personal_trainer: {
    headlines: [
      ['Professional personal training in {town}', 'Professional personal training'],
      ['One-to-one personal training in {town}', 'One-to-one personal training'],
      'Personal training for every fitness level',
      'Individual fitness coaching tailored to you',
    ],
    about: [
      [
        "We provide personal training in {town}, working with clients across different fitness levels and training backgrounds. Our sessions focus on strength, conditioning and general fitness, with programmes designed around each client's goals and schedule.",
        "We provide personal training for clients across different fitness levels and training backgrounds. Our sessions focus on strength, conditioning and general fitness, with programmes designed around each client's goals and schedule.",
      ],
      'At {name}, we offer one-to-one coaching for clients looking for a more individual approach to training. Sessions are planned around you, with single sessions and packages available.',
      "We combine structured training programmes, professional coaching and individual attention. Whether you're interested in strength training, general fitness or specialist coaching, we offer one-to-one, partner and online training.",
    ],
  },
  clinic: {
    headlines: [['{name} in {town}', '{name}'], 'Welcome to {name}'],
    about: [],
  },
};

/** One line filled in for this business: null when it needs a town the business has not given. */
function filled(line, town, name) {
  const pick = typeof line === 'string' ? line : town !== '' ? line[0] : line[1];
  if (pick === undefined || (pick.includes('{town}') && town === '')) return null;
  return pick.replaceAll('{town}', town).replaceAll('{name}', name);
}

/** The headlines and About us a business of this kind is offered, filled in with its own name and town. */
export function pageSuggestions(gym) {
  const words = WORDS[gym?.orgType] ?? WORDS.gym;
  const town = (gym?.city ?? '').trim();
  const name = (gym?.name ?? '').trim();
  const fill = (lines) => lines.map((line) => filled(line, town, name)).filter((line) => line !== null && line !== '');
  return { headlines: fill(words.headlines), about: fill(words.about) };
}
