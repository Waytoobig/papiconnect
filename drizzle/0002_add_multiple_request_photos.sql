CREATE TABLE `request_photos` (
	`id` int AUTO_INCREMENT NOT NULL,
	`requestId` int NOT NULL,
	`photoData` mediumtext NOT NULL,
	`photoMimeType` varchar(32) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `request_photos_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `request_photos` ADD CONSTRAINT `request_photos_requestId_requests_id_fk` FOREIGN KEY (`requestId`) REFERENCES `requests`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `request_photos_request_id_idx` ON `request_photos` (`requestId`);--> statement-breakpoint
INSERT INTO `request_photos` (`requestId`, `photoData`, `photoMimeType`, `createdAt`)
SELECT `id`, `photoData`, `photoMimeType`, `createdAt` FROM `requests`;--> statement-breakpoint
ALTER TABLE `requests` DROP COLUMN `photoData`;--> statement-breakpoint
ALTER TABLE `requests` DROP COLUMN `photoMimeType`;