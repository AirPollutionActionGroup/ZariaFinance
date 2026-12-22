-- V156: drop fx_rate.
--
-- The table (V42) was only a fallback for the FX lookup when the live
-- Frankfurter rate could not be fetched. Nothing ever wrote to it (no screen,
-- no import), the seed rows had been removed, and grants and funding rules
-- keep their own locked rate in their own columns — so no data depends on it.
-- The /api/v1/fx-rates lookup itself stays; without a live rate it now
-- returns an empty rate and the form asks for one by hand, as it already did
-- when the table had no row.
DROP TABLE IF EXISTS fx_rate;
