-- More equipment to pick from (ROADMAP Stage 5 item 14f; Kd at its click-through, 2026-12-07: "in equipment the list is too
-- much small for equipment to select"). Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- The exercise list's own kit words, cut to what people have: barbell, bench, cable_machine, machines, smith_machine,
-- jump_rope, mat and cardio_machines join the five of 0168, which keep their values, so no stored answer changes. "none"
-- still stands alone.
ALTER TABLE "user_fitness_profiles" DROP CONSTRAINT "user_fitness_profiles_available_equipment_check";
--> statement-breakpoint
ALTER TABLE "user_fitness_profiles"
  ADD CONSTRAINT "user_fitness_profiles_available_equipment_check"
    CHECK ("available_equipment" <@ ARRAY['none', 'dumbbells', 'barbell', 'kettlebells', 'bench', 'pull_up_bar', 'resistance_bands', 'cable_machine', 'machines', 'smith_machine', 'jump_rope', 'mat', 'cardio_machines']::text[]
           AND NOT ('none' = ANY ("available_equipment") AND cardinality("available_equipment") > 1));
