// Leave the website for another page in this same tab (Square's payment page, Q7). Its own file, so a test can stand in for
// it: the test's browser cannot go anywhere.
export function leaveFor(url) {
  window.location.assign(url);
}
