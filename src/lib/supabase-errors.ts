/** Maps an error from the licence-linking function to the message shown to the owner (AC3.1–3.3). */
export function linkStoreErrorMessage(error: { code?: string; message?: string } | null | undefined): string {
  switch (error?.code) {
    case "P0002":
    case "PT404": // 404 from the database since migration 20261210000000
      return "No store is registered under that licence number. Check the number on your food business licence.";
    case "42501":
      return error.message?.includes("another owner")
        ? "That store is already linked to another owner's account."
        : "Only store owners can link a store.";
    case "P0001":
      return "That store is already linked to your account.";
    default:
      return "We could not link that store. Please try again.";
  }
}
