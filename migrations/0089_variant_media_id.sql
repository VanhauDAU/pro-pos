-- Add media_id to product_variants for variant-specific image uploads
ALTER TABLE product_variants ADD COLUMN media_id TEXT REFERENCES media_objects(id);
