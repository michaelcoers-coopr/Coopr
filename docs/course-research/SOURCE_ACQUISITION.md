# Source acquisition, after Phase 3

These are recommendations for the next data-acquisition stage. Nothing here was downloaded. A LiDAR surface is not a surveyed putting-green contour. The provisional gates stay four independent hold-outs per hole, 3 m maximum residual, and ±5° heading. Checkpoint count alone is not ASPRS compliance.

Confirm each tile against the course bounding box before requesting it.

| Course | Dataset | Why |
| --- | --- | --- |
| Auburn Golf Course, Auburn, King County, WA | NAIP 2023 | The shipped pictures are illustrations. A NAIP scene is the aerial reference for a later cinematic or tactical plate. |
| Auburn | USGS 3DEP DEM for the course footprint | The fixture credits 3DEP for tee-to-green deltas. The tile itself is not in the repo. |
| Auburn | WA DNR LiDAR `WA_KingCounty_2021_B21` | County LiDAR for terrain context. Confirm coverage of 29630 Green River Rd SE before download. |
| High Cedars, Orting, Pierce County, WA | NAIP 2023, scene dated 2023-08-16 where that is the source of the current derivative | The package already names USDA NAIP. The full-resolution original is a master, not a git file. |
| High Cedars | WA DNR LiDAR `WA_PierceCounty_2020_A20` | County LiDAR for terrain context. Confirm coverage of the Orting course before download. |
| High Cedars | USGS 3DEP DEM | No elevation grid is stored. `elevationFt` on the card holes is null. |

Authorized sources only: USDA NAIP, USGS 3DEP, and the named Washington DNR LiDAR collections. Do not generate the production plates in this repo.
