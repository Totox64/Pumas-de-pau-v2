import type { PersonNameDto } from '@pumas/shared-contracts';

/** The signed-in parent, as named in the child dialog's "Parents" zone. */
export type SignedInParent = PersonNameDto & { readonly id: string };
