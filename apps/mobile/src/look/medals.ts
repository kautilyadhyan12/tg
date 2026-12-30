// The Achievements medals (ROADMAP Stage 5 35c-iii, 45b), made by docs/design/phone/medals/make.py: each badge's stage in its
// metal, by the server's code, and grey while it is not earned; the running records; each challenge coin in its three metals
// and grey; and the leaderboard's I, II and III. A picture is named as its file.
import coinFamiliesBronze from "../../assets/medals/coin_families_bronze.webp";
import coinFamiliesBronzeGrey from "../../assets/medals/coin_families_bronze_grey.webp";
import coinFamiliesGold from "../../assets/medals/coin_families_gold.webp";
import coinFamiliesGoldGrey from "../../assets/medals/coin_families_gold_grey.webp";
import coinFamiliesSilver from "../../assets/medals/coin_families_silver.webp";
import coinFamiliesSilverGrey from "../../assets/medals/coin_families_silver_grey.webp";
import coinFoodDaysBronze from "../../assets/medals/coin_food_days_bronze.webp";
import coinFoodDaysBronzeGrey from "../../assets/medals/coin_food_days_bronze_grey.webp";
import coinFoodDaysGold from "../../assets/medals/coin_food_days_gold.webp";
import coinFoodDaysGoldGrey from "../../assets/medals/coin_food_days_gold_grey.webp";
import coinFoodDaysSilver from "../../assets/medals/coin_food_days_silver.webp";
import coinFoodDaysSilverGrey from "../../assets/medals/coin_food_days_silver_grey.webp";
import coinForm80WorkoutsBronze from "../../assets/medals/coin_form_80_workouts_bronze.webp";
import coinForm80WorkoutsBronzeGrey from "../../assets/medals/coin_form_80_workouts_bronze_grey.webp";
import coinForm80WorkoutsGold from "../../assets/medals/coin_form_80_workouts_gold.webp";
import coinForm80WorkoutsGoldGrey from "../../assets/medals/coin_form_80_workouts_gold_grey.webp";
import coinForm80WorkoutsSilver from "../../assets/medals/coin_form_80_workouts_silver.webp";
import coinForm80WorkoutsSilverGrey from "../../assets/medals/coin_form_80_workouts_silver_grey.webp";
import coinForm90WorkoutsBronze from "../../assets/medals/coin_form_90_workouts_bronze.webp";
import coinForm90WorkoutsBronzeGrey from "../../assets/medals/coin_form_90_workouts_bronze_grey.webp";
import coinForm90WorkoutsGold from "../../assets/medals/coin_form_90_workouts_gold.webp";
import coinForm90WorkoutsGoldGrey from "../../assets/medals/coin_form_90_workouts_gold_grey.webp";
import coinForm90WorkoutsSilver from "../../assets/medals/coin_form_90_workouts_silver.webp";
import coinForm90WorkoutsSilverGrey from "../../assets/medals/coin_form_90_workouts_silver_grey.webp";
import coinKcalBurnedBronze from "../../assets/medals/coin_kcal_burned_bronze.webp";
import coinKcalBurnedBronzeGrey from "../../assets/medals/coin_kcal_burned_bronze_grey.webp";
import coinKcalBurnedGold from "../../assets/medals/coin_kcal_burned_gold.webp";
import coinKcalBurnedGoldGrey from "../../assets/medals/coin_kcal_burned_gold_grey.webp";
import coinKcalBurnedSilver from "../../assets/medals/coin_kcal_burned_silver.webp";
import coinKcalBurnedSilverGrey from "../../assets/medals/coin_kcal_burned_silver_grey.webp";
import coinTrainingDaysBronze from "../../assets/medals/coin_training_days_bronze.webp";
import coinTrainingDaysBronzeGrey from "../../assets/medals/coin_training_days_bronze_grey.webp";
import coinTrainingDaysGold from "../../assets/medals/coin_training_days_gold.webp";
import coinTrainingDaysGoldGrey from "../../assets/medals/coin_training_days_gold_grey.webp";
import coinTrainingDaysSilver from "../../assets/medals/coin_training_days_silver.webp";
import coinTrainingDaysSilverGrey from "../../assets/medals/coin_training_days_silver_grey.webp";
import coinTrainingMinutesBronze from "../../assets/medals/coin_training_minutes_bronze.webp";
import coinTrainingMinutesBronzeGrey from "../../assets/medals/coin_training_minutes_bronze_grey.webp";
import coinTrainingMinutesGold from "../../assets/medals/coin_training_minutes_gold.webp";
import coinTrainingMinutesGoldGrey from "../../assets/medals/coin_training_minutes_gold_grey.webp";
import coinTrainingMinutesSilver from "../../assets/medals/coin_training_minutes_silver.webp";
import coinTrainingMinutesSilverGrey from "../../assets/medals/coin_training_minutes_silver_grey.webp";
import medalCalorie100k from "../../assets/medals/medal_calorie_100k.webp";
import medalCalorie10k from "../../assets/medals/medal_calorie_10k.webp";
import medalCalorie1k from "../../assets/medals/medal_calorie_1k.webp";
import medalCalorie1kLocked from "../../assets/medals/medal_calorie_1k_locked.webp";
import medalCalorie50k from "../../assets/medals/medal_calorie_50k.webp";
import medalCalorie50kLocked from "../../assets/medals/medal_calorie_50k_locked.webp";
import medalClasses100 from "../../assets/medals/medal_classes_100.webp";
import medalClasses25 from "../../assets/medals/medal_classes_25.webp";
import medalClasses5 from "../../assets/medals/medal_classes_5.webp";
import medalClasses50 from "../../assets/medals/medal_classes_50.webp";
import medalClasses5Locked from "../../assets/medals/medal_classes_5_locked.webp";
import medalEarlyBird from "../../assets/medals/medal_early_bird.webp";
import medalEarlyBird100 from "../../assets/medals/medal_early_bird_100.webp";
import medalEarlyBird20 from "../../assets/medals/medal_early_bird_20.webp";
import medalEarlyBird50 from "../../assets/medals/medal_early_bird_50.webp";
import medalEarlyBirdLocked from "../../assets/medals/medal_early_bird_locked.webp";
import medalFastest10k from "../../assets/medals/medal_fastest_10k.webp";
import medalFastest10kLocked from "../../assets/medals/medal_fastest_10k_locked.webp";
import medalFastest1k from "../../assets/medals/medal_fastest_1k.webp";
import medalFastest1kLocked from "../../assets/medals/medal_fastest_1k_locked.webp";
import medalFastest5k from "../../assets/medals/medal_fastest_5k.webp";
import medalFastest5kLocked from "../../assets/medals/medal_fastest_5k_locked.webp";
import medalFiftyWorkouts from "../../assets/medals/medal_fifty_workouts.webp";
import medalFiftyWorkoutsLocked from "../../assets/medals/medal_fifty_workouts_locked.webp";
import medalFirstMeal from "../../assets/medals/medal_first_meal.webp";
import medalFirstMealLocked from "../../assets/medals/medal_first_meal_locked.webp";
import medalFirstWorkout from "../../assets/medals/medal_first_workout.webp";
import medalFirstWorkoutLocked from "../../assets/medals/medal_first_workout_locked.webp";
import medalFoodLogged100 from "../../assets/medals/medal_food_logged_100.webp";
import medalFoodLogged30 from "../../assets/medals/medal_food_logged_30.webp";
import medalFoodLogged365 from "../../assets/medals/medal_food_logged_365.webp";
import medalFoodLogged7 from "../../assets/medals/medal_food_logged_7.webp";
import medalFoodLogged7Locked from "../../assets/medals/medal_food_logged_7_locked.webp";
import medalFormMaster from "../../assets/medals/medal_form_master.webp";
import medalFormMaster100 from "../../assets/medals/medal_form_master_100.webp";
import medalFormMaster20 from "../../assets/medals/medal_form_master_20.webp";
import medalFormMaster50 from "../../assets/medals/medal_form_master_50.webp";
import medalFormMasterLocked from "../../assets/medals/medal_form_master_locked.webp";
import medalFormPerfect from "../../assets/medals/medal_form_perfect.webp";
import medalFormPerfect20 from "../../assets/medals/medal_form_perfect_20.webp";
import medalFormPerfect5 from "../../assets/medals/medal_form_perfect_5.webp";
import medalFormPerfect50 from "../../assets/medals/medal_form_perfect_50.webp";
import medalFormPerfectLocked from "../../assets/medals/medal_form_perfect_locked.webp";
import medalGymChallenges1 from "../../assets/medals/medal_gym_challenges_1.webp";
import medalGymChallenges10 from "../../assets/medals/medal_gym_challenges_10.webp";
import medalGymChallenges1Locked from "../../assets/medals/medal_gym_challenges_1_locked.webp";
import medalGymChallenges25 from "../../assets/medals/medal_gym_challenges_25.webp";
import medalGymChallenges5 from "../../assets/medals/medal_gym_challenges_5.webp";
import medalHours100 from "../../assets/medals/medal_hours_100.webp";
import medalHours25 from "../../assets/medals/medal_hours_25.webp";
import medalHours250 from "../../assets/medals/medal_hours_250.webp";
import medalHours5 from "../../assets/medals/medal_hours_5.webp";
import medalHours5Locked from "../../assets/medals/medal_hours_5_locked.webp";
import medalHundredWorkouts from "../../assets/medals/medal_hundred_workouts.webp";
import medalHundredWorkoutsLocked from "../../assets/medals/medal_hundred_workouts_locked.webp";
import medalLongestRun from "../../assets/medals/medal_longest_run.webp";
import medalLongestRunLocked from "../../assets/medals/medal_longest_run_locked.webp";
import medalMacroMaster from "../../assets/medals/medal_macro_master.webp";
import medalMacroMasterLocked from "../../assets/medals/medal_macro_master_locked.webp";
import medalMonths1 from "../../assets/medals/medal_months_1.webp";
import medalMonths12 from "../../assets/medals/medal_months_12.webp";
import medalMonths1Locked from "../../assets/medals/medal_months_1_locked.webp";
import medalMonths3 from "../../assets/medals/medal_months_3.webp";
import medalMonths6 from "../../assets/medals/medal_months_6.webp";
import medalNightOwl from "../../assets/medals/medal_night_owl.webp";
import medalNightOwl100 from "../../assets/medals/medal_night_owl_100.webp";
import medalNightOwl20 from "../../assets/medals/medal_night_owl_20.webp";
import medalNightOwl50 from "../../assets/medals/medal_night_owl_50.webp";
import medalNightOwlLocked from "../../assets/medals/medal_night_owl_locked.webp";
import medalPerfectWeek1 from "../../assets/medals/medal_perfect_week_1.webp";
import medalPerfectWeek12 from "../../assets/medals/medal_perfect_week_12.webp";
import medalPerfectWeek1Locked from "../../assets/medals/medal_perfect_week_1_locked.webp";
import medalPerfectWeek26 from "../../assets/medals/medal_perfect_week_26.webp";
import medalPerfectWeek4 from "../../assets/medals/medal_perfect_week_4.webp";
import medalPhotoMeal from "../../assets/medals/medal_photo_meal.webp";
import medalPhotoMealLocked from "../../assets/medals/medal_photo_meal_locked.webp";
import medalProteinDays100 from "../../assets/medals/medal_protein_days_100.webp";
import medalProteinDays250 from "../../assets/medals/medal_protein_days_250.webp";
import medalProteinDays30 from "../../assets/medals/medal_protein_days_30.webp";
import medalRun1000k from "../../assets/medals/medal_run_1000k.webp";
import medalRun10k from "../../assets/medals/medal_run_10k.webp";
import medalRun10kLocked from "../../assets/medals/medal_run_10k_locked.webp";
import medalRun250k from "../../assets/medals/medal_run_250k.webp";
import medalRun50k from "../../assets/medals/medal_run_50k.webp";
import medalSteps100k from "../../assets/medals/medal_steps_100k.webp";
import medalSteps100kLocked from "../../assets/medals/medal_steps_100k_locked.webp";
import medalSteps1m from "../../assets/medals/medal_steps_1m.webp";
import medalSteps3m from "../../assets/medals/medal_steps_3m.webp";
import medalSteps500k from "../../assets/medals/medal_steps_500k.webp";
import medalStreak100 from "../../assets/medals/medal_streak_100.webp";
import medalStreak100Locked from "../../assets/medals/medal_streak_100_locked.webp";
import medalStreak3 from "../../assets/medals/medal_streak_3.webp";
import medalStreak30 from "../../assets/medals/medal_streak_30.webp";
import medalStreak30Locked from "../../assets/medals/medal_streak_30_locked.webp";
import medalStreak3Locked from "../../assets/medals/medal_streak_3_locked.webp";
import medalStreak7 from "../../assets/medals/medal_streak_7.webp";
import medalStreak7Locked from "../../assets/medals/medal_streak_7_locked.webp";
import medalTenWorkouts from "../../assets/medals/medal_ten_workouts.webp";
import medalTenWorkoutsLocked from "../../assets/medals/medal_ten_workouts_locked.webp";
import medalVariety5 from "../../assets/medals/medal_variety_5.webp";
import medalVariety5Locked from "../../assets/medals/medal_variety_5_locked.webp";
import medalVarietyAll from "../../assets/medals/medal_variety_all.webp";
import medalVarietyAllLocked from "../../assets/medals/medal_variety_all_locked.webp";
import medalVisits10 from "../../assets/medals/medal_visits_10.webp";
import medalVisits100 from "../../assets/medals/medal_visits_100.webp";
import medalVisits10Locked from "../../assets/medals/medal_visits_10_locked.webp";
import medalVisits250 from "../../assets/medals/medal_visits_250.webp";
import medalVisits50 from "../../assets/medals/medal_visits_50.webp";
import medalWeeklyChallenges100 from "../../assets/medals/medal_weekly_challenges_100.webp";
import medalWeeklyChallenges25 from "../../assets/medals/medal_weekly_challenges_25.webp";
import medalWeeklyChallenges5 from "../../assets/medals/medal_weekly_challenges_5.webp";
import medalWeeklyChallenges50 from "../../assets/medals/medal_weekly_challenges_50.webp";
import medalWeeklyChallenges5Locked from "../../assets/medals/medal_weekly_challenges_5_locked.webp";
import place1 from "../../assets/medals/place_1.webp";
import place2 from "../../assets/medals/place_2.webp";
import place3 from "../../assets/medals/place_3.webp";

export const medalPictures = {
  coin_families_bronze: coinFamiliesBronze,
  coin_families_bronze_grey: coinFamiliesBronzeGrey,
  coin_families_gold: coinFamiliesGold,
  coin_families_gold_grey: coinFamiliesGoldGrey,
  coin_families_silver: coinFamiliesSilver,
  coin_families_silver_grey: coinFamiliesSilverGrey,
  coin_food_days_bronze: coinFoodDaysBronze,
  coin_food_days_bronze_grey: coinFoodDaysBronzeGrey,
  coin_food_days_gold: coinFoodDaysGold,
  coin_food_days_gold_grey: coinFoodDaysGoldGrey,
  coin_food_days_silver: coinFoodDaysSilver,
  coin_food_days_silver_grey: coinFoodDaysSilverGrey,
  coin_form_80_workouts_bronze: coinForm80WorkoutsBronze,
  coin_form_80_workouts_bronze_grey: coinForm80WorkoutsBronzeGrey,
  coin_form_80_workouts_gold: coinForm80WorkoutsGold,
  coin_form_80_workouts_gold_grey: coinForm80WorkoutsGoldGrey,
  coin_form_80_workouts_silver: coinForm80WorkoutsSilver,
  coin_form_80_workouts_silver_grey: coinForm80WorkoutsSilverGrey,
  coin_form_90_workouts_bronze: coinForm90WorkoutsBronze,
  coin_form_90_workouts_bronze_grey: coinForm90WorkoutsBronzeGrey,
  coin_form_90_workouts_gold: coinForm90WorkoutsGold,
  coin_form_90_workouts_gold_grey: coinForm90WorkoutsGoldGrey,
  coin_form_90_workouts_silver: coinForm90WorkoutsSilver,
  coin_form_90_workouts_silver_grey: coinForm90WorkoutsSilverGrey,
  coin_kcal_burned_bronze: coinKcalBurnedBronze,
  coin_kcal_burned_bronze_grey: coinKcalBurnedBronzeGrey,
  coin_kcal_burned_gold: coinKcalBurnedGold,
  coin_kcal_burned_gold_grey: coinKcalBurnedGoldGrey,
  coin_kcal_burned_silver: coinKcalBurnedSilver,
  coin_kcal_burned_silver_grey: coinKcalBurnedSilverGrey,
  coin_training_days_bronze: coinTrainingDaysBronze,
  coin_training_days_bronze_grey: coinTrainingDaysBronzeGrey,
  coin_training_days_gold: coinTrainingDaysGold,
  coin_training_days_gold_grey: coinTrainingDaysGoldGrey,
  coin_training_days_silver: coinTrainingDaysSilver,
  coin_training_days_silver_grey: coinTrainingDaysSilverGrey,
  coin_training_minutes_bronze: coinTrainingMinutesBronze,
  coin_training_minutes_bronze_grey: coinTrainingMinutesBronzeGrey,
  coin_training_minutes_gold: coinTrainingMinutesGold,
  coin_training_minutes_gold_grey: coinTrainingMinutesGoldGrey,
  coin_training_minutes_silver: coinTrainingMinutesSilver,
  coin_training_minutes_silver_grey: coinTrainingMinutesSilverGrey,
  medal_calorie_100k: medalCalorie100k,
  medal_calorie_10k: medalCalorie10k,
  medal_calorie_1k: medalCalorie1k,
  medal_calorie_1k_locked: medalCalorie1kLocked,
  medal_calorie_50k: medalCalorie50k,
  medal_calorie_50k_locked: medalCalorie50kLocked,
  medal_classes_100: medalClasses100,
  medal_classes_25: medalClasses25,
  medal_classes_5: medalClasses5,
  medal_classes_50: medalClasses50,
  medal_classes_5_locked: medalClasses5Locked,
  medal_early_bird: medalEarlyBird,
  medal_early_bird_100: medalEarlyBird100,
  medal_early_bird_20: medalEarlyBird20,
  medal_early_bird_50: medalEarlyBird50,
  medal_early_bird_locked: medalEarlyBirdLocked,
  medal_fastest_10k: medalFastest10k,
  medal_fastest_10k_locked: medalFastest10kLocked,
  medal_fastest_1k: medalFastest1k,
  medal_fastest_1k_locked: medalFastest1kLocked,
  medal_fastest_5k: medalFastest5k,
  medal_fastest_5k_locked: medalFastest5kLocked,
  medal_fifty_workouts: medalFiftyWorkouts,
  medal_fifty_workouts_locked: medalFiftyWorkoutsLocked,
  medal_first_meal: medalFirstMeal,
  medal_first_meal_locked: medalFirstMealLocked,
  medal_first_workout: medalFirstWorkout,
  medal_first_workout_locked: medalFirstWorkoutLocked,
  medal_food_logged_100: medalFoodLogged100,
  medal_food_logged_30: medalFoodLogged30,
  medal_food_logged_365: medalFoodLogged365,
  medal_food_logged_7: medalFoodLogged7,
  medal_food_logged_7_locked: medalFoodLogged7Locked,
  medal_form_master: medalFormMaster,
  medal_form_master_100: medalFormMaster100,
  medal_form_master_20: medalFormMaster20,
  medal_form_master_50: medalFormMaster50,
  medal_form_master_locked: medalFormMasterLocked,
  medal_form_perfect: medalFormPerfect,
  medal_form_perfect_20: medalFormPerfect20,
  medal_form_perfect_5: medalFormPerfect5,
  medal_form_perfect_50: medalFormPerfect50,
  medal_form_perfect_locked: medalFormPerfectLocked,
  medal_gym_challenges_1: medalGymChallenges1,
  medal_gym_challenges_10: medalGymChallenges10,
  medal_gym_challenges_1_locked: medalGymChallenges1Locked,
  medal_gym_challenges_25: medalGymChallenges25,
  medal_gym_challenges_5: medalGymChallenges5,
  medal_hours_100: medalHours100,
  medal_hours_25: medalHours25,
  medal_hours_250: medalHours250,
  medal_hours_5: medalHours5,
  medal_hours_5_locked: medalHours5Locked,
  medal_hundred_workouts: medalHundredWorkouts,
  medal_hundred_workouts_locked: medalHundredWorkoutsLocked,
  medal_longest_run: medalLongestRun,
  medal_longest_run_locked: medalLongestRunLocked,
  medal_macro_master: medalMacroMaster,
  medal_macro_master_locked: medalMacroMasterLocked,
  medal_months_1: medalMonths1,
  medal_months_12: medalMonths12,
  medal_months_1_locked: medalMonths1Locked,
  medal_months_3: medalMonths3,
  medal_months_6: medalMonths6,
  medal_night_owl: medalNightOwl,
  medal_night_owl_100: medalNightOwl100,
  medal_night_owl_20: medalNightOwl20,
  medal_night_owl_50: medalNightOwl50,
  medal_night_owl_locked: medalNightOwlLocked,
  medal_perfect_week_1: medalPerfectWeek1,
  medal_perfect_week_12: medalPerfectWeek12,
  medal_perfect_week_1_locked: medalPerfectWeek1Locked,
  medal_perfect_week_26: medalPerfectWeek26,
  medal_perfect_week_4: medalPerfectWeek4,
  medal_photo_meal: medalPhotoMeal,
  medal_photo_meal_locked: medalPhotoMealLocked,
  medal_protein_days_100: medalProteinDays100,
  medal_protein_days_250: medalProteinDays250,
  medal_protein_days_30: medalProteinDays30,
  medal_run_1000k: medalRun1000k,
  medal_run_10k: medalRun10k,
  medal_run_10k_locked: medalRun10kLocked,
  medal_run_250k: medalRun250k,
  medal_run_50k: medalRun50k,
  medal_steps_100k: medalSteps100k,
  medal_steps_100k_locked: medalSteps100kLocked,
  medal_steps_1m: medalSteps1m,
  medal_steps_3m: medalSteps3m,
  medal_steps_500k: medalSteps500k,
  medal_streak_100: medalStreak100,
  medal_streak_100_locked: medalStreak100Locked,
  medal_streak_3: medalStreak3,
  medal_streak_30: medalStreak30,
  medal_streak_30_locked: medalStreak30Locked,
  medal_streak_3_locked: medalStreak3Locked,
  medal_streak_7: medalStreak7,
  medal_streak_7_locked: medalStreak7Locked,
  medal_ten_workouts: medalTenWorkouts,
  medal_ten_workouts_locked: medalTenWorkoutsLocked,
  medal_variety_5: medalVariety5,
  medal_variety_5_locked: medalVariety5Locked,
  medal_variety_all: medalVarietyAll,
  medal_variety_all_locked: medalVarietyAllLocked,
  medal_visits_10: medalVisits10,
  medal_visits_100: medalVisits100,
  medal_visits_10_locked: medalVisits10Locked,
  medal_visits_250: medalVisits250,
  medal_visits_50: medalVisits50,
  medal_weekly_challenges_100: medalWeeklyChallenges100,
  medal_weekly_challenges_25: medalWeeklyChallenges25,
  medal_weekly_challenges_5: medalWeeklyChallenges5,
  medal_weekly_challenges_50: medalWeeklyChallenges50,
  medal_weekly_challenges_5_locked: medalWeeklyChallenges5Locked,
  place_1: place1,
  place_2: place2,
  place_3: place3,
} as const;

export type MedalPictureName = keyof typeof medalPictures;

const isMedalName = (name: string): name is MedalPictureName => Object.hasOwn(medalPictures, name);

/** A medal picture by its name, or null where this phone has none by that name. */
export function medalPicture(name: string): (typeof medalPictures)[MedalPictureName] | null {
  return isMedalName(name) ? medalPictures[name] : null;
}
