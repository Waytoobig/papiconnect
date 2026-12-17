ALTER TABLE `requests` ADD `desiredAgeMin` int;--> statement-breakpoint
ALTER TABLE `requests` ADD `desiredAgeMax` int;--> statement-breakpoint
UPDATE `requests`
SET `desiredAgeMin` = `desiredAge`, `desiredAgeMax` = `desiredAge`
WHERE `desiredAge` IS NOT NULL;