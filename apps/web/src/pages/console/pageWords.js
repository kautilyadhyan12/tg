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

/** Why choose us and the questions people ask before joining (Q9-b), from Kd's same list: each a button the owner presses,
 *  never added for them. A blank in square brackets is for the owner to fill in, and the website is not saved until it is.
 *  `[title, line]` and `[question, answer]`. */
const IDEAS = {
  gym: {
    highlights: [
      ['Flexible memberships', 'Monthly, annual and off-peak options'],
      ['Strength equipment', 'Free weights, racks and resistance machines'],
      ['Cardio facilities', 'Treadmills, bikes and rowing machines'],
      ['Member induction', 'A guided introduction to the gym and its equipment'],
      ['Extended access', 'Open [days and opening hours]'],
      ['On-site parking', 'Free parking at [where to park]'],
    ],
    questions: [
      ['What membership options are available?', 'We offer [monthly, annual or off-peak] memberships, starting from [price].'],
      ['What facilities does the gym have?', 'Our facilities include [strength equipment, cardio machines, training areas and other facilities].'],
      ['Can I visit the gym before joining?', 'Yes. We offer [gym tours, day passes or trial sessions]. Arrange your visit by [how to book].'],
      ['Is there an introduction for new members?', 'Yes. Our [induction] covers [the equipment, the facilities and how to train safely].'],
      ['What are your opening hours?', 'We are open [days] from [opening time] to [closing time].'],
    ],
  },
  studio: {
    highlights: [
      ['Small-group training', 'Classes limited to [number] people'],
      ['Expert instruction', 'Sessions led by [instructor qualifications]'],
      ['Class timetable', 'Morning, evening and weekend sessions'],
      ['Flexible class passes', 'Single sessions and multi-class packages'],
      ['Beginner programmes', 'Dedicated classes for new members'],
      ['Studio facilities', 'Changing rooms and [other facilities]'],
    ],
    questions: [
      ['What types of fitness classes do you offer?', 'Our timetable includes [class types], with sessions [days and times].'],
      ['Are classes suitable for beginners?', 'We offer [beginner classes or mixed-level classes]. Our instructors can help you choose the right class to start with.'],
      ['How do I book a class?', 'Classes can be booked [how to book]. Booking opens [how far ahead] before each session.'],
      ['What should I bring to a class?', 'We recommend [clothing, footwear and what else to bring]. Training equipment is [provided or to bring].'],
      ['What membership and payment options do you offer?', 'Choose from [monthly memberships, class passes or single sessions], starting from [price].'],
    ],
  },
  crossfit_box: {
    highlights: [
      ['Expert coaching', 'Every class led by [coach or team]'],
      ['Structured programming', 'Workouts planned by [who plans them]'],
      ['Beginner onboarding', 'An introductory programme for new members'],
      ['Workout scaling', 'Options for every experience level'],
      ['Open gym', 'Extra training time on [days and times]'],
      ['Drop-in sessions', 'Visiting athletes welcome when booked ahead'],
    ],
    questions: [
      ['Do I need previous CrossFit experience?', 'Previous experience is [needed or not needed]. New members start with [introductory programme] before joining regular classes.'],
      ['What does a typical CrossFit class include?', 'Sessions usually include [a warm-up, strength or skill work, and a workout], depending on the day.'],
      ['Are workouts adapted for different fitness levels?', 'Yes. Our coaches give [scaling options and changes] to suit your experience and ability.'],
      ['How often should I attend classes?', 'We run [number] coached sessions each week. Your coach can help you plan a schedule that suits you.'],
      ['Can I come to a trial or drop-in session?', 'Yes. We offer [trial sessions or drop-ins]. Contact us [how to contact] to arrange a visit.'],
    ],
  },
  yoga_studio: {
    highlights: [
      ['Yoga styles', '[Hatha, Vinyasa and Yin] classes'],
      ['Beginner classes', 'Dedicated sessions for new students'],
      ['Experienced teachers', 'Classes led by [teacher qualifications]'],
      ['Studio equipment', 'Yoga mats and props provided'],
      ['Private sessions', 'One-to-one teaching by appointment'],
      ['Yoga workshops', 'Specialist workshops held [how often]'],
    ],
    questions: [
      ['Which styles of yoga do you teach?', 'We teach [yoga styles], including [class names]. Each class description explains its style and level.'],
      ['Are your classes suitable for beginners?', 'Yes. We offer [beginner classes or introductory sessions], and our teachers can help you choose a class.'],
      ['What do I need to bring to class?', 'Please bring [what to bring]. We provide [mats, blocks, straps and other props].'],
      ['How long does a yoga class last?', 'Our classes last [how long], with sessions [days and times].'],
      ['Do you offer private yoga sessions?', 'Yes. We offer [one-to-one or small-group sessions]. Contact us to ask about times and prices.'],
    ],
  },
  pilates_studio: {
    highlights: [
      ['Reformer Pilates', 'Classes on professional reformer equipment'],
      ['Mat Pilates', 'Instructor-led mat classes'],
      ['Small classes', 'Limited to [number] people'],
      ['Private instruction', 'One-to-one sessions with [instructor]'],
      ['Studio equipment', '[Reformers, mats and Pilates props]'],
      ['Class packages', 'Flexible multi-session packages'],
    ],
    questions: [
      ['Do you offer mat or reformer Pilates?', 'Our studio offers [mat Pilates, reformer Pilates or both], with [classes or programmes] on the timetable.'],
      ['Are classes suitable for beginners?', 'Yes. We offer [beginner classes or introductory sessions], and our instructors can help you choose a class.'],
      ['What should I wear to a Pilates class?', 'We recommend comfortable, fitted clothing and [grip socks]. We provide [equipment] for your session.'],
      ['How many people are in each class?', 'Classes are limited to [number] people, so everyone has the equipment and attention they need.'],
      ['Can I book one-to-one Pilates sessions?', 'Yes. We offer [one-to-one or small-group sessions], subject to availability. Contact us [how to contact] to book.'],
    ],
  },
  personal_trainer: {
    highlights: [
      ['One-to-one training', 'Individual coaching with [trainer name]'],
      ['Partner sessions', 'Train together with a partner'],
      ['Individual programmes', 'Training plans built around your goals'],
      ['Flexible scheduling', 'Sessions available [days and times]'],
      ['Online coaching', 'Remote training and coaching support'],
      ['Training packages', 'Packages of [number] sessions'],
    ],
    questions: [
      ['What does personal training include?', 'Sessions include [programme planning, coached exercises and progress reviews], built around your goals.'],
      ['Where do sessions take place?', 'Sessions take place at [gym or studio], [your home] or [online], depending on the option you choose.'],
      ['How long is each session?', 'Standard sessions last [how long], with [other session lengths] by arrangement.'],
      ['What are your rates?', 'Single sessions start from [price] for [how long]. We also offer [packages].'],
      ['What happens in the first session?', 'We start with [a consultation or assessment] to understand your training background and goals, then plan your programme.'],
    ],
  },
};

/** Titles for a section of the business's own (Q10; Kd, 2026-12-09: "some extra section like kids class"): the sections a
 *  business of each kind's own website commonly has beside the ones every website here has. A title only, pressed to add an
 *  empty section; the business writes its words. None for a clinic, as its list has none. */
const SECTION_IDEAS = {
  gym: ['Personal training', 'Group classes', 'Kids classes', 'Women-only hours', 'Corporate memberships'],
  studio: ['Private sessions', 'Beginners’ course', 'Kids classes', 'Workshops', 'Corporate classes'],
  crossfit_box: ['Beginners’ course', 'Kids classes', 'Open gym', 'Competitions', 'Personal coaching'],
  yoga_studio: ['Beginners’ course', 'Private sessions', 'Workshops', 'Retreats', 'Kids yoga'],
  pilates_studio: ['Private sessions', 'Reformer classes', 'Mat classes', 'Pregnancy and postnatal', 'Beginners’ course'],
  personal_trainer: ['Online coaching', 'Small-group training', 'Outdoor sessions', 'Corporate wellness', 'Nutrition coaching'],
  clinic: [],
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
  const ideas = IDEAS[gym?.orgType] ?? (gym?.orgType === 'clinic' ? { highlights: [], questions: [] } : IDEAS.gym);
  return {
    headlines: fill(words.headlines),
    about: fill(words.about),
    highlights: ideas.highlights.map(([title, line]) => ({ title, line })),
    questions: ideas.questions.map(([question, answer]) => ({ question, answer })),
    sections: SECTION_IDEAS[gym?.orgType] ?? SECTION_IDEAS.gym,
  };
}
