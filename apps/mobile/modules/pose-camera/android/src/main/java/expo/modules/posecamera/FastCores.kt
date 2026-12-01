package expo.modules.posecamera

// How many of the phone's cores the pose model reads on (ROADMAP Stage 5 item 53i). Kotlin with no Android in it, so
// `apps/mobile/tools/check-kotlin.ps1 fast-cores` runs it on the laptop.
//
// Most phones have a few fast cores and more slow ones. Kd's moto g35 has four of each, and the model has read on four
// cores since 51b-ii. A phone with two fast cores and six slow ones (most cheaper phones' chips) gave the model two slow
// cores beside its two fast ones, and a reading waits for its slowest part: on Kd's phone, six cores (its four fast and
// two slow) answered 16 times a second where its four fast ones answered 20, with seconds as low as 6 (53i). So the model
// reads on the fast cores only, at most `most`. Android says how strong each core is (`cpu_capacity`, 1024 for the
// strongest; Kd's: 377 for each slow core and 1022 to 1024 for each fast one); a core at half the strongest or more is
// fast. A phone that does not say keeps the four of 51b-ii. Every point of every picture is the same whatever the number
// of cores (51b-ii measured it digit for digit on 1, 2 and 4).

/** Of the cores whose strength is given (null where the phone does not say), how many the model reads on: the fast ones,
 *  from 1 to `most`. Where no core's strength is known, or any one's is not, as before 53i: `most`, or every core the
 *  phone has (`cores`) if fewer. */
internal fun fastCores(strengths: List<Int?>, cores: Int, most: Int): Int {
  require(most >= 1) { "The model reads on one core at least." }
  val before = minOf(most, maxOf(1, cores))
  val known = strengths.filterNotNull().filter { it > 0 }
  if (strengths.isEmpty() || known.size != strengths.size) return before
  val strongest = known.max()
  val fast = known.count { it * 2 >= strongest }
  return fast.coerceIn(1, most)
}
