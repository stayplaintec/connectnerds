-- Original ConnectNerds taxonomy (not copied from any competitor).
insert into public.categories (slug, name, sort_order) values
  ('web-and-software', 'Web and Software', 1),
  ('design-and-creative', 'Design and Creative', 2),
  ('writing-and-translation', 'Writing and Translation', 3),
  ('marketing-and-seo', 'Marketing and SEO', 4),
  ('data-and-ai', 'Data and AI', 5),
  ('video-and-audio', 'Video and Audio', 6),
  ('business-and-admin', 'Business and Admin Support', 7),
  ('finance-and-legal', 'Finance and Legal', 8)
on conflict (slug) do nothing;

insert into public.categories (parent_id, slug, name, sort_order)
select p.id, v.slug, v.name, v.ord from public.categories p
join (values
  ('web-and-software','website-development','Website Development',1),
  ('web-and-software','mobile-apps','Mobile Apps',2),
  ('design-and-creative','logo-and-branding','Logo and Branding',1),
  ('design-and-creative','ui-ux-design','UI/UX Design',2),
  ('marketing-and-seo','seo','SEO',1),
  ('marketing-and-seo','social-media','Social Media',2),
  ('data-and-ai','data-analysis','Data Analysis',1),
  ('data-and-ai','ai-automation','AI and Automation',2)
) as v(parent_slug, slug, name, ord) on p.slug = v.parent_slug
on conflict (slug) do nothing;

insert into public.cms_settings (key, value) values
  ('commission', '{"percent": 20}'),
  ('bytes_rules', '{"free_grant": 10, "proposal_cost": 2, "invitations_per_byte": 2, "ai_optimize_cost": 1, "pack_bytes": 50, "pack_price_usd_cents": 1000}'),
  ('limits', '{"verification_video_seconds": 20, "voice_pitch_seconds": 15, "chat_file_mb": 10, "avatar_mb": 5, "media_retention_days": 90, "min_withdrawal_usd_cents": 1000}'),
  ('activation_fee', '{"usd_cents": 1000}')
on conflict (key) do nothing;

insert into public.cms_settings (key, value) values
  ('retention', '{"approved_days": 90, "rejected_days": 30}'),
  ('payment_currencies', '{"charge_currencies": ["USD"], "channels": {}, "note": "Enable a local currency only after Paystack confirms collection support for it (Decision D3)."}')
on conflict (key) do nothing;
