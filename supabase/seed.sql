-- Optional local fixture. After signing up a test account, replace the null UUID.
do $$
declare fixture_user uuid := null;
begin
  if fixture_user is not null then
    perform public.write_household(fixture_user,0,'{"products":[{"id":"oats","name":"Oats","brand":"","barcode":"","aliases":[],"category":"Pantry","packageQuantity":500,"packageUnit":"g","store":"Example market"}]}','{}');
  end if;
end $$;
