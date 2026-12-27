// Hindi for the interface: English text on the page, then what replaces it. Text that is not listed stays in English,
// and so do symbols, units, method names and the legal pages.
const PAIRS = `
Calculators|कैलकुलेटर
Workspace|कार्यक्षेत्र
Projects|परियोजनाएँ
Skip to content|सीधे सामग्री पर जाएँ
Methods and sources|विधियाँ और स्रोत
Terms|शर्तें
Privacy|गोपनीयता
For study and preliminary checks. A qualified engineer should confirm any design with site data and the local code.|यह अध्ययन और प्रारंभिक जाँच के लिए है। किसी भी डिज़ाइन की पुष्टि योग्य इंजीनियर से, साइट के आँकड़ों और स्थानीय कोड के अनुसार कराएँ।
Geotechnical calculators|भू-तकनीकी कैलकुलेटर
Stress, settlement, bearing, earth pressure and stability, each with its working and sources.|प्रतिबल, धँसाव, धारण क्षमता, मृदा दाब और स्थिरता, हर एक की गणना और स्रोत के साथ।
Find a calculator|कैलकुलेटर खोजें
footing, clay, retaining wall|नाम अंग्रेज़ी में लिखें, जैसे footing
Section workspace|खंड कार्यक्षेत्र
Draw the ground, layers and water, then find the critical slip surface. Works with DXF files from CAD.|ज़मीन, परतें और पानी बनाएँ, फिर क्रांतिक सर्पण सतह खोजें। CAD की DXF फ़ाइलें भी चलती हैं।
Open workspace|कार्यक्षेत्र खोलें
Common workflows|सामान्य कार्य-प्रवाह
Your calculators|आपके कैलकुलेटर
Saved calculations|सहेजी गई गणनाएँ
All projects and saved work|सभी परियोजनाएँ और सहेजा काम
Every method and source listed|हर विधि और स्रोत की सूची
All calculators|सभी कैलकुलेटर
Stress under loads|भार के नीचे प्रतिबल
Soil and water|मृदा और पानी
Site and lab tests|साइट और प्रयोगशाला परीक्षण
Foundations|नींव
Walls and slopes|दीवारें और ढलान
Point load|बिंदु भार
Line load|रेखा भार
Strip load|पट्टी भार
Rectangular load|आयताकार भार
Circular load|वृत्ताकार भार
Several loads together|कई भार एक साथ
Effective stress in layers|परतों में प्रभावी प्रतिबल
Weight and volume relations|भार और आयतन संबंध
Permeability test|पारगम्यता परीक्षण
Upward seepage and boiling|ऊपर की ओर रिसाव और उबाल
SPT correction|SPT सुधार
CPT interpretation|CPT विश्लेषण
Liquefaction|द्रवीकरण
Shear strength from lab tests|प्रयोगशाला से अपरूपण सामर्थ्य
Soil classification|मृदा वर्गीकरण
Bearing capacity|धारण क्षमता
Footing check to a design code|डिज़ाइन कोड से फ़ुटिंग जाँच
Footing size|फ़ुटिंग का आकार
Immediate settlement|तात्कालिक धँसाव
Consolidation settlement|संघनन धँसाव
Settlement through layers|परतों में धँसाव
Vertical drains|ऊर्ध्वाधर नालियाँ
Single pile capacity|एकल पाइल की क्षमता
Pile group|पाइल समूह
Lateral load on a pile|पाइल पर पार्श्व भार
Rankine earth pressure|रैंकिन मृदा दाब
Coulomb and earthquake pressure|कूलॉम और भूकंप दाब
Retaining wall stability|प्रतिधारक दीवार की स्थिरता
Long slope stability|लंबी ढलान की स्थिरता
Slip circle stability|सर्पण वृत्त स्थिरता
Formula and assumptions|सूत्र और मान्यताएँ
Assumptions|मान्यताएँ
Sources|स्रोत
How this was checked|इसकी जाँच कैसे हुई
Favourite|पसंदीदा
Inputs|इनपुट
Results|परिणाम
Working|गणना के चरण
Metric|मीट्रिक
Imperial|इंपीरियल
Fill soil from a project|परियोजना से मृदा मान भरें
Calculate|गणना करें
Use example|उदाहरण भरें
Clear|साफ़ करें
More options|और विकल्प
Decimal places|दशमलव स्थान
Save|सहेजें
Print report|रिपोर्ट प्रिंट करें
More actions|और कार्य
Compare with another case|दूसरी स्थिति से तुलना करें
Copy link|लिंक कॉपी करें
Save CSV|CSV सहेजें
Use this result|यह परिणाम आगे प्रयोग करें
Enlarge|बड़ा करें
Save image|चित्र सहेजें
Show values|मान दिखाएँ
Stop comparing|तुलना बंद करें
Kept|रखा गया
Now|अभी
Print|प्रिंट करें
Project|परियोजना
Client|ग्राहक
Calculation number|गणना संख्या
Revision|संशोधन
Prepared by|तैयारकर्ता
Checked by|जाँचकर्ता
Date|दिनांक
Logo|लोगो
Remove logo|लोगो हटाएँ
Save this calculation|यह गणना सहेजें
No project|कोई परियोजना नहीं
Layer|परत
Fill in|भरें
Remove|हटाएँ
Delete|मिटाएँ
Rename|नाम बदलें
Duplicate|प्रतिलिपि बनाएँ
New project|नई परियोजना
Save a backup|बैकअप सहेजें
Open a backup|बैकअप खोलें
Calculations|गणनाएँ
Not in a project|किसी परियोजना में नहीं
Add layer|परत जोड़ें
Add load|भार जोड़ें
Units|इकाइयाँ
Drawn to scale. Faint sizes are examples until you enter yours.|पैमाने पर बना है। हल्के माप उदाहरण हैं, जब तक आप अपने मान न भरें।
Calculating|गणना हो रही है
Loading|खुल रहा है
Check the highlighted value.|चिह्नित मान जाँचें।
Load|भार
Loads|भार
Your point|आपका बिंदु
Sample|नमूना
Test readings|परीक्षण के पाठ
Site tests|साइट परीक्षण
Earthquake|भूकंप
Method|विधि
Footing|फ़ुटिंग
Soil|मृदा
Water|पानी
Clay layer|चिकनी मिट्टी की परत
Stresses|प्रतिबल
Time|समय
Pile|पाइल
Load and depth|भार और गहराई
Settlement|धँसाव
Group|समूह
Drains|नालियाँ
Sieve test|छलनी परीक्षण
Wall and load|दीवार और भार
Wall|दीवार
Backfill|पृष्ठ भराव
Ground under the base|आधार के नीचे की ज़मीन
Slope|ढलान
Code and loads|कोड और भार
Horizontal offset along x|x दिशा में क्षैतिज दूरी
Horizontal offset along y|y दिशा में क्षैतिज दूरी
Depth below the load|भार के नीचे गहराई
Poisson’s ratio|प्वासों अनुपात
Length of the line|रेखा की लंबाई
Load per unit length|प्रति इकाई लंबाई भार
Length|लंबाई
Width|चौड़ाई
Radius|त्रिज्या
Shape|आकृति
Pressure shape|दाब का आकार
Applied pressure|लगाया गया दाब
Distance from the centreline|मध्य रेखा से दूरी
Distance from centre|केंद्र से दूरी
Total load|कुल भार
Width or diameter|चौड़ाई या व्यास
Soil layers, from the surface down|मृदा परतें, सतह से नीचे की ओर
Thickness|मोटाई
Unit weight above water|पानी के ऊपर इकाई भार
Unit weight below water|पानी के नीचे इकाई भार
Depth to water table|भूजल स्तर की गहराई
Depth to check|जाँच की गहराई
Unit weight of water|पानी का इकाई भार
Bulk unit weight|स्थूल इकाई भार
Water content|जल मात्रा
Specific gravity of solids|ठोस कणों का आपेक्षिक घनत्व
Void ratio|रिक्ति अनुपात
Initial void ratio|प्रारंभिक रिक्ति अनुपात
Loosest void ratio|अधिकतम रिक्ति अनुपात
Densest void ratio|न्यूनतम रिक्ति अनुपात
Test|परीक्षण
Sample length|नमूने की लंबाई
Sample cross-section|नमूने का अनुप्रस्थ क्षेत्र
Water collected|एकत्रित पानी
Head difference|शीर्ष अंतर
Field blow count|क्षेत्र में प्रहार संख्या
Hammer energy|हथौड़े की ऊर्जा
Cone resistance|शंकु प्रतिरोध
Sleeve friction|आवरण घर्षण
Total vertical stress|कुल ऊर्ध्वाधर प्रतिबल
Effective vertical stress|प्रभावी ऊर्ध्वाधर प्रतिबल
Depth|गहराई
Peak ground acceleration|शिखर भू-त्वरण
Earthquake magnitude|भूकंप का परिमाण
Normal stress|अभिलंब प्रतिबल
Cell pressure|कोष्ठ दाब
Liquid limit|द्रव सीमा
Plastic limit|सुघट्य सीमा
Method for the main result|मुख्य परिणाम की विधि
Footing shape|फ़ुटिंग की आकृति
Founding depth|नींव की गहराई
Cohesion|संसंजन
Friction angle|घर्षण कोण
Factor of safety|सुरक्षा गुणांक
Column load|स्तंभ का भार
Soil modulus|मृदा मापांक
Settlement limit|धँसाव की सीमा
Net pressure on the soil|मृदा पर शुद्ध दाब
Depth to hard layer|कठोर परत की गहराई
Clay thickness|चिकनी मिट्टी की मोटाई
Compression index|संपीडन सूचकांक
Recompression index|पुनःसंपीडन सूचकांक
Preconsolidation pressure|पूर्व-संघनन दाब
Overconsolidation ratio|अति-संघनन अनुपात
Coefficient of consolidation|संघनन गुणांक
Drainage|जल निकासी
Design code|डिज़ाइन कोड
Permanent load|स्थायी भार
Variable load|परिवर्ती भार
Pattern|विन्यास
Drain spacing|नालियों की दूरी
Pile section|पाइल का अनुप्रस्थ
Diameter or side|व्यास या भुजा
Embedded length|ज़मीन में लंबाई
Undrained strength|अनिकासित सामर्थ्य
Rows|पंक्तियाँ
Piles in each row|हर पंक्ति में पाइल
Pile diameter|पाइल का व्यास
Spacing, centre to centre|केंद्र से केंद्र की दूरी
Pile length|पाइल की लंबाई
Adhesion factor|आसंजन गुणांक
Ultimate load of one pile|एक पाइल का चरम भार
Pile head|पाइल का शीर्ष
Wall height|दीवार की ऊँचाई
Soil unit weight|मृदा का इकाई भार
Surcharge behind the wall|दीवार के पीछे अधिभार
Wall friction angle|दीवार घर्षण कोण
Total height, base to top|कुल ऊँचाई, आधार से शीर्ष तक
Base width|आधार की चौड़ाई
Toe length|पंजे की लंबाई
Stem thickness|तने की मोटाई
Base thickness|आधार की मोटाई
Backfill unit weight|भराव का इकाई भार
Backfill friction angle|भराव का घर्षण कोण
Friction angle under the base|आधार के नीचे घर्षण कोण
Allowable ground pressure|अनुमेय भू-दाब
Concrete unit weight|कंक्रीट का इकाई भार
Slope angle|ढलान का कोण
Slope height|ढलान की ऊँचाई
Effective cohesion|प्रभावी संसंजन
Effective friction angle|प्रभावी घर्षण कोण
Pore pressure ratio|रंध्र दाब अनुपात
Sand|रेत
Clay|चिकनी मिट्टी
Rectangle|आयत
Circle|वृत्त
Point|बिंदु
Strip|पट्टी
Square|वर्ग
Round|गोल
Driven|ठोका हुआ
Bored|बोर किया हुआ
Top and bottom|ऊपर और नीचे
One side only|केवल एक ओर
Vertical stress increase|ऊर्ध्वाधर प्रतिबल वृद्धि
Vertical stress increase (Boussinesq)|ऊर्ध्वाधर प्रतिबल वृद्धि (Boussinesq)
Vertical stress increase (Westergaard)|ऊर्ध्वाधर प्रतिबल वृद्धि (Westergaard)
Shear stress|अपरूपण प्रतिबल
Pore water pressure|रंध्र जल दाब
Porosity|सरंध्रता
Degree of saturation|संतृप्ति की मात्रा
Dry unit weight|शुष्क इकाई भार
Saturated unit weight|संतृप्त इकाई भार
Submerged unit weight|निमग्न इकाई भार
Lowest factor of safety|न्यूनतम सुरक्षा गुणांक
Allowable load|अनुमेय भार
Allowable group load|समूह का अनुमेय भार
Ultimate group load|समूह का चरम भार
Allowable horizontal load|अनुमेय क्षैतिज भार
Ultimate horizontal load|चरम क्षैतिज भार
Ultimate capacity|चरम क्षमता
Shaft resistance|पार्श्व प्रतिरोध
Base resistance|आधार प्रतिरोध
Group efficiency|समूह दक्षता
Governed by|निर्णायक
Final settlement|अंतिम धँसाव
Settlement at the given time|दिए गए समय पर धँसाव
Smallest width|न्यूनतम चौड़ाई
Share of resistance used|प्रतिरोध का प्रयुक्त अंश
Design load|डिज़ाइन भार
Design resistance|डिज़ाइन प्रतिरोध
Safe load|सुरक्षित भार
Active thrust|सक्रिय बल
Passive thrust|निष्क्रिय बल
Factor of safety against sliding|फिसलन के विरुद्ध सुरक्षा गुणांक
Factor of safety against overturning|पलटने के विरुद्ध सुरक्षा गुणांक
Highest ground pressure|अधिकतम भू-दाब
Lowest ground pressure|न्यूनतम भू-दाब
Eccentricity|उत्केंद्रता
Pressure bulb|दाब बल्ब
Stress with depth|गहराई के साथ प्रतिबल
Critical slip circle|क्रांतिक सर्पण वृत्त
New|नया
Open or import|खोलें या आयात करें
Save file|फ़ाइल सहेजें
Export DXF|DXF निर्यात करें
Example|उदाहरण
Help|सहायता
Select|चुनें
Ground|ज़मीन
Cut|खुदाई
Fill|भराव
Anchor|एंकर
Measure|मापें
Boreholes|बोरहोल
Lines|रेखाएँ
Soils|मृदाएँ
Walls|दीवारें
Stability|स्थिरता
Movement|विस्थापन
Command|आदेश
Snap|ग्रिड
Undo|पूर्ववत करें
Redo|फिर से करें
Finish line|रेखा पूरी करें
Add stage|चरण जोड़ें
Draw a ground section|ज़मीन का खंड बनाएँ
Draw the ground|ज़मीन बनाएँ
Import boreholes|बोरहोल आयात करें
Open an example|उदाहरण खोलें
Calculate every stage|हर चरण की गणना करें
Calculate settlement|धँसाव की गणना करें
Find how it fails|देखें यह कैसे टूटता है
Work out the movement|विस्थापन की गणना करें
Movement starting from|विस्थापन कहाँ से गिनें
This stage, without its loads|यही चरण, बिना भार
Required factor of safety|आवश्यक सुरक्षा गुणांक
Depth of tension crack|तनाव दरार की गहराई
Level of a hard base|कठोर आधार का स्तर
Add soil|मृदा जोड़ें
Stiffness|दृढ़ता
Permeability|पारगम्यता
Close|बंद करें
`;
const WORDS = new Map(PAIRS.trim().split('\n').map((l) => l.split('|')));
export const hindi = (text) => { const t = text.trim(), found = WORDS.get(t); return found ? text.replace(t, () => found) : null; };

const ATTRIBUTES = ['aria-label', 'placeholder'];
function turn(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    // Names a person typed, and code, are left alone.
    if (node.parentElement?.closest('script, style, .soil-name, [data-own]')) return;
    const next = hindi(node.data);
    if (next) node.data = next;
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  for (const a of ATTRIBUTES) { const next = node.hasAttribute(a) && hindi(node.getAttribute(a)); if (next) node.setAttribute(a, next); }
  for (const child of node.childNodes) turn(child);
}

export function start() {
  document.documentElement.lang = 'hi';
  turn(document.body);
  new MutationObserver((list) => list.forEach((c) => { if (c.type === 'childList') c.addedNodes.forEach(turn); else turn(c.target); }))
    .observe(document.body, { childList: true, subtree: true, characterData: true });
}
