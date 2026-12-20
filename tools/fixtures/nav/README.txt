Real answers fetched 20.12.2026 (public places Erfurt -> Weimar).
valhalla_route_trimmed.json: REAL /route answer, trimmed: first 8 of 41 maneuvers, first 20 of 849 elevation values, shape cut to its first ~300 characters (polyline precision 6; the cut may end mid-point, shape indices beyond the cut do not exist here). Request: costing bicycle, bicycle_type Road, units kilometers, language en-US, elevation_interval 30.
Facts: elevation is an array in the LEG ("elevation", with "elevation_interval"), not in trip. maneuver.length is km, time is s. Types seen: 1 start, 8 continue, 9 slight right, 10 right, 15 left; trace_route answer has the same structure without elevation and contained "Make a left U-turn". street_names is missing on unnamed ways.
/trace_route (shape_match map_snap): same structure, no elevation, locations original_index 0 and last.
valhalla_height.json: /height with range:true.
photon_*.json: real answers. limit=6 returned 5. Photon sent NO Access-Control-Allow-Origin on a request without Origin header (we call it from the server anyway). Valhalla sends access-control-allow-origin: *. No rate-limit headers on either.
