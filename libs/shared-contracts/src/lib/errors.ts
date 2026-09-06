/**
 * Enveloppe d'erreur d'API — **contrat transverse** partagé par toutes les
 * routes du Worker (auth, référentiel, futurs domaines), cf. DT-027.
 *
 * Module **neutre**, sans dépendance à un domaine particulier : chaque
 * domaine apporte son propre type de code d'erreur (ex. `AuthErrorCode`,
 * `ReferentielErrorCode`) via le paramètre générique `Code`, plutôt que
 * d'agréger une union centrale (`ApiErrorCode`) qui forcerait ce module à
 * connaître tous les domaines — écarté par DT-027 (couplage inter-modules,
 * risque de cycle d'import).
 */
export interface ErrorResponse<Code extends string = string> {
  readonly error: {
    readonly code: Code;
    readonly message: string;
  };
}
