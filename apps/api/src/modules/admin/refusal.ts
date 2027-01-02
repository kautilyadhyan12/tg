/** A change on the admin page that the server would not make, in words the page shows as they are. */
export class AdminRefusal extends Error {
  constructor(
    readonly statusCode: 404 | 409,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "AdminRefusal";
  }
}
