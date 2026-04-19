# ASTRATECH PRICING TOOL — PROJECT BRIEF

## WHAT THIS IS
A web-based fastener pricing calculator for Astratech Solutions (www.astratechsolutions.net). The company is a precision sourcing/trading company based in Sangamner, Maharashtra, India. They source fasteners from Indian contract manufacturers and sell to customers in Europe and North America.

The owner needs to generate accurate customer quotations WITHOUT waiting for slow manufacturer quotes. This tool calculates bottom-up pricing from raw material cost through to final customer price in EUR/USD/GBP.

## TECH STACK
- **Backend:** Node.js + Express
- **Database:** SQLite (single file, easy backup)
- **Frontend:** HTML + vanilla JS + CSS (NO React, NO frameworks — keep it simple like a single-page app)
- **Hosting:** Hostinger VPS (Ubuntu, Nginx reverse proxy, PM2 process manager)
- **Design style:** Dark navy theme (#0F172A), gold accents (#C8A04A), Roboto font — matching existing Astratech branding

## SINGLE USER
Only one person uses this tool. No login/auth system needed for now. No password protection yet.

## PROJECT STRUCTURE (Modular)
Each module is a separate file. Changing one module must NOT break others.

```
astratech-pricing/
├── server.js                    # Express server entry point
├── package.json
├── database/
│   ├── db.js                    # SQLite connection & init
│   ├── schema.sql               # All table definitions
│   └── seed.sql                 # Default data (materials, processes, plating)
├── modules/
│   ├── materials.js             # Material price CRUD + lookup
│   ├── weight-calculator.js     # Fastener weight from dimensions
│   ├── process-cost.js          # Manufacturing process cost logic
│   ├── plating-cost.js          # Surface treatment cost logic
│   ├── overhead.js              # Manufacturer overhead + your overhead
│   ├── export-cost.js           # Freight, insurance, customs, docs
│   ├── currency.js              # INR → EUR/USD/GBP conversion
│   ├── margin.js                # Profit margin logic
│   └── quotation-engine.js      # Master engine — pulls all modules → final price
├── routes/
│   ├── api.js                   # All API endpoints
│   ├── materials-routes.js
│   ├── settings-routes.js
│   └── quotation-routes.js
├── public/
│   ├── index.html               # Main SPA shell
│   ├── css/
│   │   └── style.css            # All styling
│   └── js/
│       ├── app.js               # Main frontend logic, routing
│       ├── materials-ui.js      # Materials management screen
│       ├── calculator-ui.js     # Price calculation screen
│       ├── settings-ui.js       # Settings screen
│       └── history-ui.js        # Calculation history screen
├── backups/                     # Auto-generated daily backups
└── CLAUDE.md                    # Project instructions for Claude Code
```

## THE PRICING CALCULATION FLOW (Step by Step)

### INPUT: User enters
- Product type: Hex Bolt, Socket Head Screw, Hex Nut, Flat Washer, etc.
- Standard: DIN 933, DIN 912, DIN 934, DIN 125, ISO 4762, etc.
- Size: M4, M5, M6, M8, M10, M12, M14, M16, M20, M24
- Length: (for bolts/screws) 10mm to 300mm
- Material: Carbon Steel (various grades), Stainless Steel (SS304, SS316), Brass, Aluminium
- Property class: 4.8, 8.8, 10.9, 12.9 (for steel) or A2-70, A4-80 (for stainless)
- Surface finish: Plain, Zinc plated (yellow/blue/white/black), Nickel, Black oxide, Dacromet, Geomet
- Quantity: number of pieces
- Incoterm: EXW, FOB, CIF, DAP, DDP

### CALCULATION STEPS:

**Step 1: Weight per piece**
Calculate from standard dimensions (head diameter, head height, thread diameter, length, pitch).
Formula varies by product type — hex bolt is different from nut is different from washer.
Use standard density: Steel 7.85 g/cm³, SS 7.93, Brass 8.50, Aluminium 2.70

**Step 2: Raw material cost per piece**
= Weight × Material rate per kg × (1 + waste factor)
Waste factors: Cold heading 8%, CNC turning 25%, Stamping/blanking 20%, Hot forging 12%

**Step 3: Manufacturing process cost**
Depends on product type → determines which process is used:
- Hex bolts/screws (small-medium): Cold heading + thread rolling
- Hex bolts (large M20+): Hot forging + machining
- Nuts: Hot forging or cold forming + tapping
- Washers: Stamping/blanking
- Standoffs/spacers: CNC turning
- Special parts: CNC turning

Process cost is per 1000 pieces, varies by size bracket.

**Step 4: Heat treatment cost (if applicable)**
Required for property class 8.8, 10.9, 12.9
Rate per kg (typically ₹8-15/kg for quench & temper)

**Step 5: Surface treatment cost**
Rate per kg, varies by plating type:
- Plain/self-colour: ₹0
- Zinc plated: ₹18-25/kg
- Black oxide: ₹12-18/kg
- Nickel plated: ₹40-60/kg
- Dacromet: ₹80-120/kg
- Geomet: ₹90-130/kg
- Hot-dip galvanizing: ₹25-35/kg

**Step 6: Secondary operations**
- Thread locking patch (Nylok): ₹0.50-2.00/pc depending on size
- Marking/stamping: ₹0.10-0.50/pc
- Sorting/inspection: ₹2-5/kg

**Step 7: Packaging cost**
- Bulk poly bag: ₹2-5 per kg
- Small box (1000 pcs): ₹8-15 per box
- Custom packaging: configurable

**Step 8: Manufacturer subtotal**
= Sum of steps 2-7

**Step 9: Manufacturer margin**
= Subtotal × (1 + manufacturer_margin%)
Default: 20% (configurable per product family)

**Step 10: Your India costs**
- Third-party inspection: 2-5% (configurable)
- Domestic transport to port: ₹ per kg (configurable)
- Your sourcing overhead: 3-5% (configurable)

**Step 11: Export costs (based on Incoterm selected)**
- EXW: No export costs added
- FOB: + customs clearance + port handling + documentation
- CIF: + FOB costs + sea freight + insurance
- DAP: + CIF costs + destination customs + local delivery
- DDP: + DAP costs + import duties + destination country VAT (not charged but noted)

Freight rates stored per destination region (EU, UK, US) in ₹/kg for sea freight LCL.

**Step 12: Currency conversion**
Convert total INR → EUR/USD/GBP using manually entered exchange rate.
Add currency buffer % (default 2%) to protect against rate movement.

**Step 13: Your margin**
= Converted price × (1 + your_margin%)
Default: 15% (configurable)

**Step 14: Final customer price**
Per piece price in selected currency. Also show per 1000 pcs and per kg.

### OUTPUT:
- Price per piece
- Price per 1000 pieces
- Price per kg
- Full cost breakdown (collapsible) showing every step
- Currency: EUR, USD, or GBP

## DATABASE TABLES

### materials
- id, name, grade, type (steel/stainless/brass/aluminium/nylon), density, rate_per_kg, rate_currency (INR), last_updated

### standards_library
- id, standard_name (DIN 933), product_type (hex_bolt), head_type, head_diameter_mm, head_height_mm, thread_pitch_mm (per size), across_flats_mm
- This is a lookup table so weight calculator can auto-pull dimensions

### process_master
- id, process_name, rate_type (per_1000pcs / per_kg / per_hour), size_bracket, rate, notes

### plating_master
- id, plating_name, rate_per_kg, min_thickness_um, notes

### overhead_settings
- id, setting_name, value, type (percentage/fixed), notes

### freight_master
- id, destination_region, mode (sea_lcl/sea_fcl/air), rate_per_kg, handling_charge_fixed, notes

### currency_rates
- id, currency_code (EUR/USD/GBP), rate_vs_inr, buffer_percentage, last_updated

### calculation_history
- id, timestamp, product_description, quantity, material, finish, incoterm, destination, cost_breakdown_json, final_price_per_pc, currency, notes

## SCREENS / PAGES (Frontend)

### 1. Dashboard
- Quick stats: total calculations this month, average margin, last material update date
- Quick-start button to new calculation
- Recent calculations list

### 2. Price Calculator (MAIN SCREEN)
- Left side: Input form (product type, standard, size, length, material, finish, qty, incoterm, destination)
- Right side: Live cost breakdown updating as you fill inputs
- Bottom: Final price in big numbers (per pc, per 1000, per kg)
- "Save Calculation" button → saves to history
- "Export" button → copies formatted text for email/Quote Manager

### 3. Materials Management
- Table of all materials with current rates
- Edit rate inline
- "Last Updated" column with visual indicator (green = <7 days, yellow = 7-14 days, red = >14 days)
- Add new material button

### 4. Process & Plating Rates
- Two tabs: Manufacturing Processes | Surface Treatments
- Same inline-edit table format as Materials

### 5. Settings
- Overhead percentages (manufacturer margin, your overhead, inspection %)
- Freight rates per region
- Currency rates
- Export cost components
- Backup management (trigger manual backup, see backup history)

### 6. Calculation History
- Searchable/filterable table of all past calculations
- Click to view full breakdown
- Click to re-calculate (loads inputs into calculator with current rates — shows price change)

## DESIGN GUIDELINES
- Dark background: #0F172A (navy)
- Cards/surfaces: #1E293B (lighter navy)
- Accent/highlights: #C8A04A (gold)
- Text: #F1F5F9 (light gray)
- Muted text: #94A3B8
- Success: #22C55E
- Warning: #F59E0B
- Error: #EF4444
- Font: Roboto (body), JetBrains Mono (numbers/prices)
- Border radius: 6px
- Minimal shadows, clean lines

## PHASE 1 SCOPE (Build this first)
1. Full project structure with all files
2. SQLite database with all tables + seed data
3. Materials management screen (CRUD)
4. Weight calculator for: Hex Bolt (DIN 933), Socket Head Cap Screw (DIN 912), Hex Nut (DIN 934), Flat Washer (DIN 125)
5. Process cost module with cold heading, CNC turning, stamping
6. Plating cost module with Plain, Zinc, Black oxide, Nickel
7. Complete calculation engine wiring all modules
8. Price calculator screen with live breakdown
9. Calculation history (save + view)
10. Settings screen for overheads, freight, currency
11. Daily automated SQLite backup
12. Ready to deploy on Hostinger VPS

## IMPORTANT NOTES
- All monetary values stored in INR internally, converted to customer currency only at display
- Weight calculations must be accurate — use standard ISO/DIN dimension tables
- Every cost step must be visible in the breakdown (transparency builds trust in the tool)
- Code must be clean, well-commented, modular — owner is new to development and needs to understand the code
- No authentication for now
- No mobile optimization for now — desktop only
- No integration with other tools for now
