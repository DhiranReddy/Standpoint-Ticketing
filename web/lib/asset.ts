/** The address of a file in public/venues, stamped so browsers can keep it for good: when any of them changes, so does the stamp. */
export const asset = (path: string) => `/venues/${path}?v=${process.env.VENUE_FILES ?? "dev"}`;
