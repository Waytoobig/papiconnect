CREATE TABLE `requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`lookingFor` varchar(40) NOT NULL,
	`gender` varchar(40) NOT NULL,
	`preferredGender` varchar(40) NOT NULL,
	`age` int NOT NULL,
	`location` varchar(80) NOT NULL,
	`description` text NOT NULL,
	`phone` varchar(30) NOT NULL,
	`photoData` mediumtext NOT NULL,
	`photoMimeType` varchar(32) NOT NULL,
	`privacyConsentAt` timestamp NOT NULL,
	`status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`reviewedAt` timestamp,
	CONSTRAINT `requests_id` PRIMARY KEY(`id`)
);
