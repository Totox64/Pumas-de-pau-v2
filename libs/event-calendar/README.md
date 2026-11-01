# event-calendar

Calendrier partagé par l'espace club et la vitrine, sans gabarit ni style : modèle du mois, groupement par jour, règle « +N » et comportement d'une case (clavier, ARIA). Chaque app garde son HTML et son SCSS. Décision : [DT-052](../../docs/decisions/decisions-techniques.md).

Import : `@pumas/event-calendar`, réservé aux fronts (tag `platform:angular`).

- `monthWeeks(month, today, selectedDay)` : semaines complètes du mois et état de chaque jour (`MonthDay`).
- `groupByDate(items, startsAtOf)` : éléments par jour de début.
- `visibleInDay(items)` : éléments affichés et nombre restant pour « +N ».
- Directive `[pumasMonthDayCell]` (entrée : le `MonthDay`, sortie `daySelect`) : à poser sur une case rendue dans des éléments `role="row"` et `role="grid"`.
