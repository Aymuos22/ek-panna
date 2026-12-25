-- Sample data for local development. Safe to run repeatedly.
INSERT INTO genres (id, name) VALUES ('social-realism', 'Social realism') ON CONFLICT DO NOTHING;

INSERT INTO authors (id, name, name_native, birth_year, death_year, portrait_source_url, portrait_license)
VALUES ('premchand', 'Premchand', 'प्रेमचंद', 1880, 1936,
  'https://commons.wikimedia.org/wiki/File:Munshi_Premchand_with_wife_Shivrani_Devi.jpg',
  'PD-India-photo-1958')
ON CONFLICT DO NOTHING;

INSERT INTO books (id, author_id, genre_id, title, title_native, description, original_language, published_year,
  text_language, text_source_url, text_license)
VALUES ('godaan', 'premchand', 'social-realism', 'Godaan', 'गोदान',
  'Hori, a farmer, sets out to call on his landlord. On the road he meets a cow he has always longed to own.',
  'hi-IN', 1936, 'hi-IN', 'https://hi.wikisource.org/wiki/प्रेमचंद_रचनावली_६',
  'Public domain in India (author died in 1936)')
ON CONFLICT DO NOTHING;
