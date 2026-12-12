// The worst thing a link on a business's website could do: send a visitor somewhere harmful (ROADMAP Q9-a). The kept
// cases are real: each was read on 2026-12-10 in the footer or page data of a real fitness business's own website (the
// site is named beside it), so the rule is tested against links people really publish, not against its own lists. The
// refused cases are the ways a link is made to look like a service's while going elsewhere.
import { describe, expect, it } from "vitest";
import { GYM_PAGE_LINKS, pageLinkWords, readPageLink, shownPageLink, type GymPageLink } from "../src/pageLinks.js";

const kept = (link: GymPageLink, typed: string): string | null => {
  const read = readPageLink(link, typed);
  if (!read.ok) throw new Error(`${link} refused ${typed}: ${read.problem}`);
  return read.url;
};
const problem = (link: GymPageLink, typed: string): string => {
  const read = readPageLink(link, typed);
  return read.ok ? `kept ${String(read.url)}` : read.problem;
};

describe("a link copied from a real fitness business's website is kept as the service's own address", () => {
  it.each<[GymPageLink, string, string, string]>([
    // puregym.com
    ["tiktok", "https://www.tiktok.com/@puregymofficial", "https://www.tiktok.com/@puregymofficial", "puregym.com"],
    ["instagram", "https://www.instagram.com/puregymofficial/?hl=en", "https://www.instagram.com/puregymofficial/", "puregym.com"],
    ["youtube", "https://www.youtube.com/channel/UCBbB-PR9CsGcMnswP04TbhQ", "https://www.youtube.com/channel/UCBbB-PR9CsGcMnswP04TbhQ", "puregym.com"],
    ["facebook", "https://en-gb.facebook.com/puregym/", "https://www.facebook.com/puregym", "puregym.com"],
    ["facebook", "https://www.facebook.com/puregym/", "https://www.facebook.com/puregym", "puregym.com"],
    // anytimefitness.com
    ["facebook", "https://www.facebook.com/AnytimeFitness", "https://www.facebook.com/AnytimeFitness", "anytimefitness.com"],
    ["instagram", "https://www.instagram.com/anytimefitness/", "https://www.instagram.com/anytimefitness/", "anytimefitness.com"],
    ["youtube", "https://www.youtube.com/user/AnytimeFitnessLLC", "https://www.youtube.com/user/AnytimeFitnessLLC", "anytimefitness.com"],
    // crunch.com: an older channel's own name, straight after the host
    ["facebook", "https://www.facebook.com/crunch", "https://www.facebook.com/crunch", "crunch.com"],
    ["instagram", "https://www.instagram.com/crunchgym", "https://www.instagram.com/crunchgym/", "crunch.com"],
    ["youtube", "https://www.youtube.com/crunch", "https://www.youtube.com/crunch", "crunch.com"],
    ["tiktok", "https://www.tiktok.com/@crunchfitness", "https://www.tiktok.com/@crunchfitness", "crunch.com"],
    // f45training.com
    ["instagram", "https://instagram.com/f45_training/", "https://www.instagram.com/f45_training/", "f45training.com"],
    ["youtube", "https://www.youtube.com/user/F45Training", "https://www.youtube.com/user/F45Training", "f45training.com"],
    ["facebook", "https://www.facebook.com/F45FunctionalTraining", "https://www.facebook.com/F45FunctionalTraining", "f45training.com"],
    ["tiktok", "https://www.tiktok.com/@f45_training?lang=en", "https://www.tiktok.com/@f45_training", "f45training.com"],
    // orangetheory.com
    ["facebook", "https://www.facebook.com/OrangetheoryFitness", "https://www.facebook.com/OrangetheoryFitness", "orangetheory.com"],
    ["instagram", "https://www.instagram.com/orangetheory/", "https://www.instagram.com/orangetheory/", "orangetheory.com"],
    ["youtube", "https://www.youtube.com/user/OrangeTheoryFitness", "https://www.youtube.com/user/OrangeTheoryFitness", "orangetheory.com"],
    // goldsgym.com
    ["instagram", "https://www.instagram.com/goldsgym/", "https://www.instagram.com/goldsgym/", "goldsgym.com"],
    ["facebook", "https://www.facebook.com/goldsgym", "https://www.facebook.com/goldsgym", "goldsgym.com"],
    // corepoweryoga.com: TikTok's own share marks after the name
    ["instagram", "https://instagram.com/corepoweryoga", "https://www.instagram.com/corepoweryoga/", "corepoweryoga.com"],
    ["tiktok", "https://www.tiktok.com/@corepoweryogaofficial?_r=1&_t=ZT-95XOYlXtYR3", "https://www.tiktok.com/@corepoweryogaofficial", "corepoweryoga.com"],
    ["facebook", "https://www.facebook.com/CorePowerYoga", "https://www.facebook.com/CorePowerYoga", "corepoweryoga.com"],
    ["youtube", "https://www.youtube.com/user/CorePowerYoga", "https://www.youtube.com/user/CorePowerYoga", "corepoweryoga.com"],
    // thegymgroup.com
    ["tiktok", "https://www.tiktok.com/@thegymgroup", "https://www.tiktok.com/@thegymgroup", "thegymgroup.com"],
    ["instagram", "https://www.instagram.com/thegymgroup/?hl=en", "https://www.instagram.com/thegymgroup/", "thegymgroup.com"],
    ["youtube", "https://www.youtube.com/user/TheGymGroupUK", "https://www.youtube.com/user/TheGymGroupUK", "thegymgroup.com"],
  ])("%s %s (%s)", (link, typed, want) => {
    expect(kept(link, typed)).toBe(want);
  });
});

describe("a link as a person types or shares it is kept", () => {
  it.each<[GymPageLink, string, string]>([
    // A name on its own, with or without its "@".
    ["instagram", "@ironhouse.gym", "https://www.instagram.com/ironhouse.gym/"],
    ["instagram", "ironhouse_gym", "https://www.instagram.com/ironhouse_gym/"],
    ["tiktok", "@ironhouse", "https://www.tiktok.com/@ironhouse"],
    ["youtube", "@IronHouseGym", "https://www.youtube.com/@IronHouseGym"],
    ["facebook", "ironhousegym", "https://www.facebook.com/ironhousegym"],
    // Without https, with http, in capitals, with spaces round it.
    ["instagram", "instagram.com/ironhouse", "https://www.instagram.com/ironhouse/"],
    ["instagram", "  www.instagram.com/ironhouse  ", "https://www.instagram.com/ironhouse/"],
    ["facebook", "http://facebook.com/ironhousegym", "https://www.facebook.com/ironhousegym"],
    ["instagram", "HTTPS://WWW.INSTAGRAM.COM/IronHouse", "https://www.instagram.com/IronHouse/"],
    // The share buttons' own marks, and a phone's own Facebook and YouTube.
    ["instagram", "https://www.instagram.com/ironhouse?igsh=MWx0ZnBzZ3lxb2F2", "https://www.instagram.com/ironhouse/"],
    ["youtube", "https://youtube.com/@ironhouse?si=8hF2kQpZ", "https://www.youtube.com/@ironhouse"],
    ["youtube", "https://m.youtube.com/@ironhouse/videos", "https://www.youtube.com/@ironhouse"],
    ["facebook", "https://m.facebook.com/ironhousegym/about", "https://www.facebook.com/ironhousegym"],
    ["facebook", "https://www.facebook.com/profile.php?id=100064123456789&mibextid=ZbWKwL", "https://www.facebook.com/profile.php?id=100064123456789"],
    ["facebook", "https://www.facebook.com/share/1AbCdEfGhJ/?mibextid=wwXIfr", "https://www.facebook.com/share/1AbCdEfGhJ/"],
    ["facebook", "https://www.facebook.com/p/Iron-House-Gym-100063123456789/", "https://www.facebook.com/p/Iron-House-Gym-100063123456789/"],
    ["facebook", "https://www.facebook.com/people/Iron-House-Gym/100063123456789/", "https://www.facebook.com/people/Iron-House-Gym/100063123456789/"],
    ["facebook", "https://fb.com/ironhousegym", "https://www.facebook.com/ironhousegym"],
    ["tiktok", "https://vm.tiktok.com/ZMh1aBc23/", "https://vm.tiktok.com/ZMh1aBc23/"],
    ["tiktok", "https://www.tiktok.com/t/ZT2aBcDeF/", "https://www.tiktok.com/t/ZT2aBcDeF/"],
    ["tiktok", "https://www.tiktok.com/@ironhouse/video/7301234567890123456?is_from_webapp=1", "https://www.tiktok.com/@ironhouse"],
    ["youtube", "https://youtu.be/dQw4w9WgXcQ?si=abc", "https://youtu.be/dQw4w9WgXcQ"],
    ["youtube", "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"],
    ["youtube", "https://www.youtube.com/shorts/dQw4w9WgXcQ", "https://www.youtube.com/shorts/dQw4w9WgXcQ"],
    // The business's own website, http made https.
    ["website", "www.ironhouse.com", "https://www.ironhouse.com/"],
    ["website", "http://ironhouse.co.uk/classes", "https://ironhouse.co.uk/classes"],
    ["website", "https://ironhousegym.wixsite.com/home?lang=en#top", "https://ironhousegym.wixsite.com/home"],
    ["website", "https://www.ironhouse.co.uk/?utm_source=instagram&fbclid=IwAR0abc", "https://www.ironhouse.co.uk/"],
    // A doubled slash in a page's own path is the site's, not another address.
    ["website", "https://ironhouse.co.uk/a//b.c", "https://ironhouse.co.uk/a//b.c"],
    ["website", "https://ironhouse.co.uk/blog//post.html", "https://ironhouse.co.uk/blog//post.html"],
    // A page name in other letters, as Facebook writes it in its address.
    ["facebook", "https://www.facebook.com/pages/Caf%C3%A9-Fit/123456789", "https://www.facebook.com/pages/Caf%C3%A9-Fit/123456789/"],
    ["website", "https://linktr.ee/ironhouse", "https://linktr.ee/ironhouse"],
    ["website", "münchen-fitness.de", "https://xn--mnchen-fitness-gsb.de/"],
  ])("%s %s", (link, typed, want) => {
    expect(kept(link, typed)).toBe(want);
  });

  it("an empty box is no link", () => {
    for (const link of GYM_PAGE_LINKS) expect(readPageLink(link, "   ")).toEqual({ ok: true, url: null });
  });
});

describe("the worst thing: a link that would send a visitor somewhere else is never kept", () => {
  it.each<[GymPageLink, string, string]>([
    // Look-alike hosts: the service's name inside another site's address, or written in other letters.
    ["instagram", "https://instagram.com.free-gift.io/ironhouse", "not_this_service"],
    ["instagram", "https://free-gift.io/instagram.com/ironhouse", "not_this_service"],
    ["instagram", "https://instagrarn.com/ironhouse", "not_this_service"],
    ["instagram", `https://${String.fromCodePoint(0x456)}nstagram.com/ironhouse`, "not_this_service"],
    ["facebook", "https://facebook.com-login.help/ironhouse", "not_this_service"],
    ["facebook", "https://faceb00k.com/ironhouse", "not_this_service"],
    ["youtube", "https://youtube.com.watch-free.co/@ironhouse", "not_this_service"],
    ["tiktok", "https://tiktok.co/@ironhouse", "not_this_service"],
    // A name before the host: the browser goes to what follows the "@".
    ["instagram", "https://www.instagram.com@free-gift.io/ironhouse", "not_this_service"],
    ["facebook", "https://facebook.com:pass@free-gift.io/", "not_this_service"],
    ["instagram", "https://user@instagram.com/ironhouse", "not_this_service"],
    // The services' own addresses that bounce visitors on to another site.
    ["instagram", "https://l.instagram.com/?u=https%3A%2F%2Ffree-gift.io", "not_this_service"],
    ["facebook", "https://l.facebook.com/l.php?u=https%3A%2F%2Ffree-gift.io", "not_this_service"],
    ["facebook", "https://lm.facebook.com/l.php?u=https%3A%2F%2Ffree-gift.io", "not_this_service"],
    ["facebook", "https://www.facebook.com/l.php?u=https%3A%2F%2Ffree-gift.io", "no_page"],
    ["facebook", "https://www.facebook.com/flx/warn/?u=https%3A%2F%2Ffree-gift.io", "no_page"],
    ["facebook", "https://www.facebook.com/login.php?next=https%3A%2F%2Ffree-gift.io", "no_page"],
    ["facebook", "https://www.facebook.com/dialog/oauth?redirect_uri=https%3A%2F%2Ffree-gift.io", "no_page"],
    ["youtube", "https://www.youtube.com/redirect?q=https%3A%2F%2Ffree-gift.io", "no_page"],
    ["youtube", "https://www.youtube.com/attribution_link?u=https%3A%2F%2Ffree-gift.io", "no_page"],
    ["tiktok", "https://www.tiktok.com/link/v2?target=https%3A%2F%2Ffree-gift.io", "no_page"],
    ["instagram", "https://www.instagram.com/accounts/login/?next=https%3A%2F%2Ffree-gift.io", "no_page"],
    // A path that turns into another host, and a port.
    ["instagram", "https://www.instagram.com\\@free-gift.io", "no_page"],
    ["instagram", "https://www.instagram.com:8443/ironhouse", "not_this_service"],
    // Not a web address at all.
    ["instagram", "javascript:alert(1)//instagram.com/ironhouse", "not_this_service"],
    ["facebook", "data:text/html,<script>alert(1)</script>", "not_this_service"],
    ["youtube", "file:///etc/passwd", "not_this_service"],
    ["tiktok", "ftp://tiktok.com/@ironhouse", "not_this_service"],
    // Unseen characters inside: never an address somebody copied whole.
    ["instagram", `instagram.com/iron${String.fromCodePoint(0x200b)}house`, "not_this_service"],
    ["instagram", "instagram.com/iron house", "not_this_service"],
    // The website: a number in place of a name, a computer's own name, a short link that hides where it goes.
    ["website", "javascript:alert(1)", "not_a_website"],
    ["website", "https://192.168.1.10/admin", "not_a_website"],
    ["website", "https://0x7f.1/", "not_a_website"],
    ["website", "https://[::1]/", "not_a_website"],
    ["website", "http://localhost:3000", "not_a_website"],
    ["website", "https://ironhouse.local/", "not_a_website"],
    ["website", "https://admin:secret@ironhouse.com/", "not_a_website"],
    ["website", "https://ironhouse.com:8080/", "not_a_website"],
    ["website", "ironhouse", "not_a_website"],
    ["website", "https://bit.ly/3xYzAbC", "short_link"],
    ["website", "tinyurl.com/ironhouse", "short_link"],
    // The website box (round one, H-2): an address copied from a post or a search goes through another site first. Each
    // is a real form: Facebook's and Instagram's link shims, YouTube's and Google's redirects, Telegram's instant view.
    ["website", "https://l.facebook.com/l.php?u=https%3A%2F%2Fevil.example%2F&h=AT0abc", "redirect"],
    ["website", "https://lm.facebook.com/l.php?u=https%3A%2F%2Fevil.example", "redirect"],
    ["website", "https://l.instagram.com/?u=https%3A%2F%2Fevil.example", "redirect"],
    ["website", "https://www.youtube.com/redirect?q=https://evil.example", "redirect"],
    ["website", "https://www.google.com/url?sa=t&url=https://evil.example", "redirect"],
    ["website", "https://t.me/iv?url=https://evil.example", "redirect"],
    // A path that carries another address.
    ["website", "https://web.archive.org/web/2024/https://evil.example", "redirect"],
    ["website", "https://go.example-tracker.net/out/https%3A%2F%2Fevil.example", "redirect"],
    // A service's own page belongs in that service's box.
    ["website", "https://www.facebook.com/ironhousegym", "social_link"],
    ["website", "instagram.com/ironhouse", "social_link"],
    ["website", "https://www.tiktok.com/@ironhouse", "social_link"],
    ["website", "https://youtu.be/dQw4w9WgXcQ", "social_link"],
    // A page that takes money for whoever made it (Q6): a payment link's host, or PayPal's own payment link (its help's example).
    ["website", "https://rzp.io/l/ironhouse", "payment_link"],
    ["website", "https://www.paypal.com/ncp/payment/F3YMU2ZGT49XX", "payment_link"],
    ["website", "paypal.com/paypalme/IronHouse", "payment_link"],
    // Names that are no page (round one, L-2): nothing but dots, and %-codes that hide an address.
    ["tiktok", "@..", "no_page"],
    ["youtube", "@..-", "no_page"],
    ["instagram", "https://www.instagram.com/.../", "no_page"],
    ["instagram", "@iron..house", "no_page"],
    ["instagram", "@ironhouse.", "no_page"],
    ["youtube", "https://www.youtube.com/redirect%3Fq%3Dhttps%3A%2F%2Fexample.org", "no_page"],
    ["facebook", "https://www.facebook.com/groups/l.php%3Fu%3Dhttps%3A%2F%2Fevil.example/", "no_page"],
    ["facebook", "https://www.facebook.com/pages/x%2F..%2Fl.php/123456789", "no_page"],
    // %-codes of unseen characters, and a broken one: never a name somebody copied whole (re-check).
    ["youtube", "https://www.youtube.com/c/%E2%80%AE", "no_page"],
    ["youtube", "https://www.youtube.com/user/Iron%E2%80%8BHouse", "no_page"],
    ["facebook", "https://www.facebook.com/p/Iron%C2%A0House/", "no_page"],
    ["facebook", "https://www.facebook.com/groups/Iron%C3/", "no_page"],
  ])("%s %s → %s", (link, typed, want) => {
    expect(problem(link, typed)).toBe(want);
  });

  // Words no list here has heard of: a service the boxes do not take, and a service's other products.
  it.each<[GymPageLink, string, string]>([
    ["instagram", "https://www.threads.net/@ironhouse", "not_this_service"],
    ["instagram", "https://www.instagram.com/p/C1aBcDeFgHi/", "no_page"],
    ["instagram", "https://www.instagram.com/", "no_page"],
    ["instagram", "@explore", "no_page"],
    ["facebook", "https://www.messenger.com/t/ironhousegym", "not_this_service"],
    ["facebook", "https://www.facebook.com/events/123456789/", "no_page"],
    ["facebook", "https://www.facebook.com/watch/?v=123456789", "no_page"],
    ["facebook", "https://www.facebook.com/profile.php?id=ironhouse", "no_page"],
    ["youtube", "https://music.youtube.com/channel/UCBbB-PR9CsGcMnswP04TbhQ", "not_this_service"],
    ["youtube", "https://www.youtube.com/channel/not-a-channel", "no_page"],
    ["youtube", "https://www.youtube.com/watch?v=short", "no_page"],
    ["tiktok", "https://www.tiktok.com/foryou", "no_page"],
    ["tiktok", "https://www.tiktok.com/@", "no_page"],
    ["tiktok", "https://www.instagram.com/ironhouse", "not_this_service"],
  ])("%s %s → %s", (link, typed, want) => {
    expect(problem(link, typed)).toBe(want);
  });

  it.each<[string, string]>([
    ["https://href.li/?https://evil.example", "https://href.li/"],
    ["https://jump.unknown-redirector.net/go?to=https%3A%2F%2Fevil.example", "https://jump.unknown-redirector.net/go"],
    ["https://away.vk.com/away.php?to=https%3A%2F%2Fevil.example", "https://away.vk.com/away.php"],
  ])("a redirect service no list knows keeps no query: %s", (typed, want) => {
    expect(kept("website", typed)).toBe(want);
  });
});

describe("what is kept reads back as itself, and the public page draws nothing else", () => {
  it("every kept link reads back unchanged", () => {
    for (const [link, typed] of [
      ["instagram", "https://www.instagram.com/puregymofficial/?hl=en"],
      ["facebook", "https://en-gb.facebook.com/puregym/"],
      ["facebook", "https://www.facebook.com/profile.php?id=100064123456789&mibextid=ZbWKwL"],
      ["tiktok", "https://vm.tiktok.com/ZMh1aBc23/"],
      ["youtube", "https://youtu.be/dQw4w9WgXcQ?si=abc"],
      ["website", "http://ironhouse.co.uk/classes?x=1"],
    ] as [GymPageLink, string][]) {
      const once = kept(link, typed);
      expect(once).not.toBeNull();
      expect(shownPageLink(link, once)).toBe(once);
    }
  });

  it("a stored link the rule would not keep as it is, is not drawn", () => {
    expect(shownPageLink("instagram", "https://l.instagram.com/?u=https%3A%2F%2Ffree-gift.io")).toBeNull();
    expect(shownPageLink("instagram", "https://instagram.com/ironhouse")).toBeNull();
    expect(shownPageLink("facebook", "javascript:alert(1)")).toBeNull();
    expect(shownPageLink("website", "https://bit.ly/3xYzAbC")).toBeNull();
    expect(shownPageLink("youtube", null)).toBeNull();
  });
});

describe("what the business reads", () => {
  it("names the service, how to copy its link, and an example", () => {
    expect(pageLinkWords("instagram", "not_this_service")).toBe(
      "This isn't an Instagram link. On Instagram, open your profile, press Share profile, then Copy link, and paste it here.",
    );
    expect(pageLinkWords("facebook", "no_page")).toBe("Add the link to your own Facebook page, such as facebook.com/yourpage.");
    expect(pageLinkWords("website", "short_link")).toBe("Paste your website's full address, not a short link.");
    expect(pageLinkWords("website", "not_a_website")).toBe("Check your website's address. It should look like www.yourbusiness.com.");
    expect(pageLinkWords("website", "redirect")).toBe("This link goes through another site first. Open your website and copy its address from the bar at the top.");
    expect(pageLinkWords("website", "social_link")).toBe("This is a social media link. Paste it in its own box above, and your website's address here.");
  });
});
