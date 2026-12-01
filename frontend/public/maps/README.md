# 离线地图资源

footprint-land.json 由 Natural Earth 的 ne_110m_land.geojson 转换为等距圆柱投影路径，仅保留海岸线，不绘制国界或行政区划。坐标转换：x=(longitude+180)×1200/360，y=(90-latitude)×600/180，路径保留两位小数。

footprint-cities.json 从 Natural Earth 的 ne_10m_populated_places 提取简体中文名、英文名、WGS84 坐标、人口排序和显示级别，用于本地城市查找及底图标签。

来源：https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_110m_land.geojson 、https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_10m_populated_places.geojson
许可：Natural Earth 公共领域数据，https://www.naturalearthdata.com/about/terms-of-use/ 。不要求用户联网请求地图服务，不加载第三方瓦片，不发送用户位置。
