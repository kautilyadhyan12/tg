// The email to a business's owners before a new version of KWAZO's Business Terms (ROADMAP Stage 4 item 15d): its
// words for one document and for two, on one day and on two, and a business name that could break the page.
import { describe, expect, it } from "vitest";
import { termsNoticeEmail } from "../src/modules/orgs/businessTerms/email.js";

const LINK = "https://getkwazo.com/console/iron-gym/settings#kwazo-business-terms";
const BT = { key: "businessTerms", version: "2", changes: "Fees are billed on the first of the month.", takesEffectOn: "2027-01-10" } as const;
const DPA = { key: "dataAgreement", version: "1.1", changes: null, takesEffectOn: "2027-01-10" } as const;

describe("the owners' email about a new version", () => {
  it("both documents on one day: both named in the subject and heading, each in its own box, the day said once in each sentence", () => {
    const mail = termsNoticeEmail({ to: "priya@example.com", ownerName: "Priya Shah", businessName: "Iron Gym", documents: [BT, DPA], reviewLink: LINK });
    expect(mail.subject).toBe("Updates to KWAZO's Business Terms and Data Processing Agreement for Iron Gym");
    expect(mail.text).toContain("Hi Priya,");
    expect(mail.text).toContain("Business Terms, version 2\nWhat changes: Fees are billed on the first of the month.\nTakes effect for Iron Gym: 10 January 2027");
    expect(mail.text).toContain("Data Processing Agreement, version 1.1\nWhat changes: Read the new version for the details.\nTakes effect for Iron Gym: 10 January 2027");
    expect(mail.text).toContain("If nobody does, they apply to Iron Gym from 10 January 2027 while Iron Gym keeps using KWAZO.");
    expect(mail.text).toContain(`Review and accept: ${LINK}`);
    expect(mail.text).toContain("Thank you,\n\nKWAZO\n");
    expect(mail.text).not.toContain("team");
    expect(mail.text).toContain("Sent by KWAZO to the owners of Iron Gym.");
  });

  it("two days: the first one where a sentence needs one day, each document its own", () => {
    const mail = termsNoticeEmail({ to: "p@example.com", ownerName: null, businessName: "Iron Gym", documents: [BT, { ...DPA, takesEffectOn: "2027-01-05" }], reviewLink: LINK });
    expect(mail.text.startsWith("Hi")).toBe(false);
    expect(mail.text).toContain("they apply to Iron Gym from the day shown for each");
    expect(mail.text).toContain("before 5 January 2027.");
    expect(mail.html).toContain("The new versions take effect for Iron Gym from 5 January 2027.");
  });

  it("a business name with markup is printed as words, on one line", () => {
    const mail = termsNoticeEmail({ to: "p@example.com", ownerName: "Sam", businessName: 'Gym <b>"One"</b>\nTwo', documents: [BT], reviewLink: LINK });
    expect(mail.html).not.toContain("<b>");
    expect(mail.html).toContain("Gym &lt;b&gt;&quot;One&quot;&lt;/b&gt; Two");
    expect(mail.subject).toBe('Updates to KWAZO\'s Business Terms for Gym <b>"One"</b> Two');
  });
});
