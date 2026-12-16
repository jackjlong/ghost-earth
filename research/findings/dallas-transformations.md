# Dallas transformations recorded in this release

These are the site successions and events already published in `public/datasets/dallas-core.json`. Each one cites a source in that file. This page does not add claims beyond that bundle.

The graph contains 63 edges: 32 `OCCUPIED_BY`, 13 `REPLACED_BY`, 13 `PRECEDED_BY`, and 5 `ADJACENT_TO`. I listed the 13 `REPLACED_BY` edges from the JSON. Fourteen places hold more than one structure: eight historic succession sites share a place id for an earlier pair, and six contemporary context places group many 2026 OSM footprints. Five replacements point at a 2026 OSM footprint on a context place rather than sharing the historic place id: Baker→Whitacre Tower, Praetorian→Forty Five Ten, Palace→Santander Tower, Medical Arts→Republic Center, and Southland→Renaissance Tower.

## Site successions (`REPLACED_BY`)

| Site | Earlier structure | Later structure | Edge year |
| :--- | :--- | :--- | ---: |
| Courthouse square | Fourth Dallas County Courthouse (1872), vanished | Old Red Courthouse (1892), altered | 1892 |
| 1321 Commerce | Old Dallas City Hall (1889), vanished | The Adolphus Hotel (1912), altered | 1912 |
| 1400 Commerce / AT&T Plaza | Oriental Hotel (1893), vanished | Baker Hotel (1925), vanished | 1925 |
| 1400 Commerce / AT&T Plaza | Baker Hotel (1925), vanished | Whitacre Tower, surviving | 1984 |
| 1800 Main | Old Federal Building and U.S. Post Office (1888), vanished | Mercantile National Bank Building (1943), altered | 1943 |
| 1900 Elm | Original Majestic Theatre (1905), vanished | Titche-Goettinger Building (1929), altered | 1929 |
| 1933 Main | First Cumberland Presbyterian Church, vanished | Original Dallas Hilton (1925), altered | 1925 |
| Carnegie / Statler block | Carnegie Dallas Public Library (1901), vanished | Statler Hilton Hotel (1956), altered | 1956 |
| Santa Fe / Murphy site | GC&SF Freight Depot (1887), vanished | Santa Fe Terminal Building No. 1 (1924), altered | 1924 |
| 1607 Main | Praetorian Building (1909), vanished | Forty Five Ten, surviving | 2016 |
| Palace / Elm Theater Row | Palace Theatre (1921), vanished | Santander Tower, surviving | 1974 |
| 1719 Pacific | Medical Arts Building (1923), vanished | Republic Center, surviving | 1980 |
| 1200 Main | Hotel Southland (1909), vanished | Renaissance Tower, surviving | 1974 |

The Oriental → Baker → Whitacre Tower chain is two `REPLACED_BY` edges. Oriental and Baker share `place-oriental-baker-site`; Whitacre Tower is the 2026 OSM successor on a context place. The other four contemporary successors (Forty Five Ten, Santander Tower, Republic Center, Renaissance Tower) are the same pattern: vanished building on its historic place, `REPLACED_BY` to a surviving OSM footprint.

Vanished structures with no outgoing `REPLACED_BY` edge in this bundle: Grand Windsor Hotel, Dallas Opera House, Melba Theatre, Old Mill / Rialto Theatre, Dallas Morning News / A.H. Belo Building, Gaston Building, and the Union Terminal coach yard and engine house.

Surviving or altered buildings that the dataset does not pair with a demolished predecessor on the same place include the Wilson Building, Magnolia Building, 1921 Majestic Theatre, Union Station, Interurban Building, Neiman Marcus flagship, Kirby Building, Sanger Brothers, Dallas Municipal Building, Texas School Book Depository, Davis Building, First Baptist sanctuary, and Dallas Power & Light.

## Events the dataset dates

| Year | Event title in the dataset |
| ---: | :--- |
| 1880 | Fourth Dallas County Courthouse fire |
| 1892 | Completion of Old Red |
| 1901 | Dallas Opera House fire and reconstruction; opening of the Carnegie library |
| 1908 | Great Trinity River flood |
| 1909 | Praetorian Building completed |
| 1910 | Demolition of the 1889 city hall for the Adolphus |
| 1912 | Houston Street Viaduct opens |
| 1916 | Rail lines consolidated at Union Station |
| 1921 | Majestic and Palace theatres open |
| 1924 | Oriental Hotel demolished; Baker Hotel construction |
| 1928 | Trinity channel diversion and levee floodway |
| 1934 | Pegasus installed on the Magnolia Building |
| 1939 | 1888 federal building demolished for the Mercantile tower |
| 1949 | H&TC corridor converted toward Central Expressway |
| 1954 | Carnegie library demolished |
| 1970 | Palace and Melba theatres demolished |
| 1980 | Baker Hotel implosion |
| 2013 | Praetorian Building demolished |

## Infrastructure the maps still show

Eight infrastructure features are published: the pre-1930 Trinity meander, the 1932 floodway diversion, the H&TC corridor, the T&P tracks along Pacific Avenue, the Union Terminal rail spine, the Houston Street Viaduct, the GC&SF Murphy Street spur, and the interurban loop. Their evidence crops are on a representative sheet. Because these geometries are long, the crop center can sit hundreds of meters from the line's centroid. That offset is disclosed in the coverage report. It is not a footprint match.
