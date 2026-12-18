# Coding standards

These are the rules a reviewer applies to a diff. Each one is a judgement call
that no script can make. Mechanical checks live in scripts and CI, not here.

## Documentation

- **Each ADR link backs the claim next to it.** Place the link right after the
  words its ADR actually supports, not at the end of a sentence that also says
  things the ADR doesn't. If no ADR records a claim, give it no link.
- **The ARCHITECTURE translations match their source.** `ARCHITECTURE.en.md`
  and `ARCHITECTURE.es.md` say what `ARCHITECTURE.md` says: nothing left out,
  nothing added, no shift in meaning. Technical terms and `GLOSSARY.md` terms
  stay in English. Section count, the diagram and the ADR links are checked by
  `scripts/check-architecture.sh`.
