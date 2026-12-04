-- Add plan description and feature highlights for live landing-page pricing
ALTER TABLE plans ADD COLUMN description TEXT;
ALTER TABLE plans ADD COLUMN features_json TEXT;
