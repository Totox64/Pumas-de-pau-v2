/** Small references shared by several contracts. */

/** Identifier + display name of a referential item (category, team). */
export interface NamedRefDto {
  readonly id: string;
  readonly name: string;
}

/** A person's name only (parents, other parent of a child). */
export interface PersonNameDto {
  readonly firstName: string;
  readonly lastName: string;
}
