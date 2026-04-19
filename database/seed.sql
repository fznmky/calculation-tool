-- Astratech Pricing Tool — Seed Data
-- Run once to populate all default values

-- ============================================================
-- MATERIALS
-- ============================================================
INSERT OR IGNORE INTO materials (name, grade, type, density, rate_per_kg) VALUES
-- Carbon Steel (India fastener wire rod / bar stock, 2025-26 market rates)
-- 4.8: low-carbon SAE 1006/1010 wire rod
-- 8.8: medium-carbon boron steel SAE 10B21/10B38 wire rod
-- 10.9: alloy steel 42CrMo4 bar/rod (MAJOR diff from 8.8 — different steel entirely)
-- 12.9: alloy steel SCM440 / 42CrMoS4 higher purity
('Carbon Steel', '4.8', 'steel', 7.85, 57.00),
('Carbon Steel', '8.8', 'steel', 7.85, 70.00),
('Carbon Steel', '10.9', 'steel', 7.85, 98.00),
('Carbon Steel', '12.9', 'steel', 7.85, 112.00),
-- Stainless Steel (A2-70 and A4-80 wire rod, India 2025-26)
('Stainless Steel', 'SS304 / A2-70', 'stainless', 7.93, 262.00),
('Stainless Steel', 'SS316 / A4-80', 'stainless', 7.93, 335.00),
-- Brass (CZ108 / C26000, LME copper-indexed)
('Brass', 'CZ108', 'brass', 8.50, 510.00),
-- Aluminium (6061-T6 bar stock)
('Aluminium', 'Al6061', 'aluminium', 2.70, 178.00);

-- ============================================================
-- STANDARDS LIBRARY — DIN 933 (Full Thread Hex Bolt)
-- Columns: standard, product_type, size, thread_dia, pitch, head_dia, head_height, AF, AC, nut_thick, washer_OD, washer_ID, washer_T
-- head_diameter_mm here is the across-corners (e) for weight calc; across_flats is the wrench size
-- ============================================================
INSERT OR IGNORE INTO standards_library
  (standard_name, product_type, size, thread_diameter_mm, thread_pitch_mm, head_diameter_mm, head_height_mm, across_flats_mm, across_corners_mm)
VALUES
('DIN 933', 'hex_bolt', 'M4',  4,  0.70, 7.66,  2.80, 7,   7.66),
('DIN 933', 'hex_bolt', 'M5',  5,  0.80, 8.79,  3.50, 8,   8.79),
('DIN 933', 'hex_bolt', 'M6',  6,  1.00, 11.05, 4.00, 10,  11.05),
('DIN 933', 'hex_bolt', 'M8',  8,  1.25, 14.38, 5.30, 13,  14.38),
('DIN 933', 'hex_bolt', 'M10', 10, 1.50, 17.77, 6.40, 16,  17.77),
('DIN 933', 'hex_bolt', 'M12', 12, 1.75, 20.03, 7.50, 18,  20.03),
('DIN 933', 'hex_bolt', 'M14', 14, 2.00, 23.35, 8.80, 21,  23.35),
('DIN 933', 'hex_bolt', 'M16', 16, 2.00, 26.75, 10.00, 24, 26.75),
('DIN 933', 'hex_bolt', 'M20', 20, 2.50, 33.53, 12.50, 30, 33.53),
('DIN 933', 'hex_bolt', 'M24', 24, 3.00, 39.98, 15.00, 36, 39.98);

-- ============================================================
-- STANDARDS LIBRARY — DIN 931 (Partial Thread Hex Bolt)
-- Same head geometry as DIN 933; partial thread run-out handled in weight calc
-- ============================================================
INSERT OR IGNORE INTO standards_library
  (standard_name, product_type, size, thread_diameter_mm, thread_pitch_mm, head_diameter_mm, head_height_mm, across_flats_mm, across_corners_mm)
VALUES
('DIN 931', 'hex_bolt', 'M4',  4,  0.70, 7.66,  2.80, 7,   7.66),
('DIN 931', 'hex_bolt', 'M5',  5,  0.80, 8.79,  3.50, 8,   8.79),
('DIN 931', 'hex_bolt', 'M6',  6,  1.00, 11.05, 4.00, 10,  11.05),
('DIN 931', 'hex_bolt', 'M8',  8,  1.25, 14.38, 5.30, 13,  14.38),
('DIN 931', 'hex_bolt', 'M10', 10, 1.50, 17.77, 6.40, 16,  17.77),
('DIN 931', 'hex_bolt', 'M12', 12, 1.75, 20.03, 7.50, 18,  20.03),
('DIN 931', 'hex_bolt', 'M14', 14, 2.00, 23.36, 8.80, 21,  23.36),
('DIN 931', 'hex_bolt', 'M16', 16, 2.00, 26.75, 10.00, 24, 26.75),
('DIN 931', 'hex_bolt', 'M20', 20, 2.50, 32.95, 12.50, 30, 32.95),
('DIN 931', 'hex_bolt', 'M24', 24, 3.00, 39.55, 15.00, 36, 39.55);

-- ============================================================
-- STANDARDS LIBRARY — DIN 912 (Socket Head Cap Screw)
-- head_diameter_mm = socket head outer diameter; head_height = socket head height
-- ============================================================
INSERT OR IGNORE INTO standards_library
  (standard_name, product_type, size, thread_diameter_mm, thread_pitch_mm, head_diameter_mm, head_height_mm, across_flats_mm)
VALUES
('DIN 912', 'socket_screw', 'M4',  4,  0.70, 7.00,  4.00, 3.0),
('DIN 912', 'socket_screw', 'M5',  5,  0.80, 8.50,  5.00, 4.0),
('DIN 912', 'socket_screw', 'M6',  6,  1.00, 10.00, 6.00, 5.0),
('DIN 912', 'socket_screw', 'M8',  8,  1.25, 13.00, 8.00, 6.0),
('DIN 912', 'socket_screw', 'M10', 10, 1.50, 16.00, 10.00, 8.0),
('DIN 912', 'socket_screw', 'M12', 12, 1.75, 18.00, 12.00, 10.0),
('DIN 912', 'socket_screw', 'M14', 14, 2.00, 21.00, 14.00, 12.0),
('DIN 912', 'socket_screw', 'M16', 16, 2.00, 24.00, 16.00, 14.0),
('DIN 912', 'socket_screw', 'M20', 20, 2.50, 30.00, 20.00, 17.0),
('DIN 912', 'socket_screw', 'M24', 24, 3.00, 36.00, 24.00, 19.0);

-- ============================================================
-- STANDARDS LIBRARY — DIN 934 (Hex Nut)
-- nut_thickness_mm used instead of head_height; across_flats = wrench size
-- ============================================================
INSERT OR IGNORE INTO standards_library
  (standard_name, product_type, size, thread_diameter_mm, thread_pitch_mm, across_flats_mm, across_corners_mm, nut_thickness_mm)
VALUES
('DIN 934', 'hex_nut', 'M4',  4,  0.70, 7,   7.66,  3.20),
('DIN 934', 'hex_nut', 'M5',  5,  0.80, 8,   8.79,  4.00),
('DIN 934', 'hex_nut', 'M6',  6,  1.00, 10,  11.05, 5.00),
('DIN 934', 'hex_nut', 'M8',  8,  1.25, 13,  14.38, 6.50),
('DIN 934', 'hex_nut', 'M10', 10, 1.50, 16,  17.77, 8.00),
('DIN 934', 'hex_nut', 'M12', 12, 1.75, 18,  20.03, 10.00),
('DIN 934', 'hex_nut', 'M14', 14, 2.00, 21,  23.35, 11.00),
('DIN 934', 'hex_nut', 'M16', 16, 2.00, 24,  26.75, 13.00),
('DIN 934', 'hex_nut', 'M20', 20, 2.50, 30,  33.53, 16.00),
('DIN 934', 'hex_nut', 'M24', 24, 3.00, 36,  39.98, 19.00);

-- ============================================================
-- STANDARDS LIBRARY — DIN 125 (Flat Washer, Form A)
-- washer_OD, washer_ID, washer_T used; thread_diameter = nominal bolt size
-- ============================================================
INSERT OR IGNORE INTO standards_library
  (standard_name, product_type, size, thread_diameter_mm, thread_pitch_mm, washer_outer_diameter_mm, washer_inner_diameter_mm, washer_thickness_mm)
VALUES
('DIN 125', 'flat_washer', 'M4',  4,  0, 9.0,  4.3,  0.8),
('DIN 125', 'flat_washer', 'M5',  5,  0, 10.0, 5.3,  1.0),
('DIN 125', 'flat_washer', 'M6',  6,  0, 12.0, 6.4,  1.6),
('DIN 125', 'flat_washer', 'M8',  8,  0, 16.0, 8.4,  1.6),
('DIN 125', 'flat_washer', 'M10', 10, 0, 20.0, 10.5, 2.0),
('DIN 125', 'flat_washer', 'M12', 12, 0, 24.0, 13.0, 2.5),
('DIN 125', 'flat_washer', 'M14', 14, 0, 28.0, 15.0, 2.5),
('DIN 125', 'flat_washer', 'M16', 16, 0, 30.0, 17.0, 3.0),
('DIN 125', 'flat_washer', 'M20', 20, 0, 37.0, 21.0, 3.0),
('DIN 125', 'flat_washer', 'M24', 24, 0, 44.0, 25.0, 4.0);

-- ============================================================
-- PROCESS MASTER
-- Cold heading rates (per 1000 pcs), CNC turning (per 1000 pcs), Stamping (per 1000 pcs)
-- Hot forging (per kg), Tapping (per 1000 pcs)
-- ============================================================
INSERT OR IGNORE INTO process_master (process_name, size_bracket, rate_type, rate, notes) VALUES
-- Cold heading + thread rolling (India 2025-26 rates, per 1000 pcs)
-- M4-M8:   100-200T presses, small tooling — ₹800/1000
-- M10-M16: 400-800T presses, expensive hard-metal dies — ₹4500/1000
('cold_heading', 'M4-M8',   'per_1000pcs', 800.00,  'Cold heading + thread rolling, 100-200T press'),
('cold_heading', 'M10-M16', 'per_1000pcs', 4500.00, 'Cold heading + thread rolling, 400-800T press'),
-- Hot forging (M20+ bolts/nuts — hammer/press forge + machine finish)
('hot_forging',  'M20-M24', 'per_kg',       32.00,  'Press/hammer forging + trim + machining per kg'),
-- Thread tapping for nuts (per 1000 pcs)
('tapping',      'M4-M8',   'per_1000pcs',  480.00, 'Nut thread tapping, small diameter'),
('tapping',      'M10-M16', 'per_1000pcs',  900.00, 'Nut thread tapping, medium diameter'),
('tapping',      'M20-M24', 'per_1000pcs', 1600.00, 'Nut thread tapping, large diameter'),
-- Stamping / blanking (for flat washers, progressive die)
('stamping',     'M4-M10',  'per_1000pcs',  320.00, 'Progressive die blanking, light tooling'),
('stamping',     'M12-M24', 'per_1000pcs',  680.00, 'Heavy progressive die, large washers'),
-- CNC turning (bar stock, precision turned parts)
('cnc_turning',  'M4-M10',  'per_1000pcs', 1800.00, 'CNC lathe bar-stock turning, small dia'),
('cnc_turning',  'M12-M24', 'per_1000pcs', 3200.00, 'CNC lathe bar-stock turning, large dia'),
-- Heat treatment — Quench & Temper (for 8.8, 10.9, 12.9)
('heat_treatment', 'all',   'per_kg',       18.00,  'Q&T batch furnace, India 2025-26 rate');

-- ============================================================
-- PLATING MASTER
-- ============================================================
INSERT OR IGNORE INTO plating_master (plating_name, rate_per_kg, min_thickness_um, notes) VALUES
('Plain / Self Colour',     0.00,  0,   'No surface treatment'),
('Zinc Plated (Yellow)',    22.00, 5,   'Yellow chromate passivation'),
('Zinc Plated (White)',     20.00, 5,   'Clear/white chromate passivation'),
('Zinc Plated (Blue)',      21.00, 5,   'Blue chromate passivation'),
('Zinc Plated (Black)',     24.00, 5,   'Black chromate passivation'),
('Black Oxide',             15.00, NULL,'Hot blackening process'),
('Nickel Plated',           50.00, 5,   'Electroless or electrolytic nickel'),
('Dacromet',               100.00, 5,   'Zinc-aluminium flake coating'),
('Geomet',                 110.00, 5,   'Chrome-free version of Dacromet'),
('Hot-Dip Galvanizing',     30.00, 45,  'HDG — thick coating, M10+ typical');

-- ============================================================
-- OVERHEAD SETTINGS
-- ============================================================
INSERT OR IGNORE INTO overhead_settings (setting_name, value, type, notes) VALUES
('manufacturer_margin',        28.00, 'percentage', 'Mfg profit margin — 25-30% typical for medium/large high-tensile fasteners'),
('third_party_inspection',      3.00, 'percentage', 'SGS / BV / TÜV inspection cost % on FOB value'),
('domestic_transport_per_kg',   3.00, 'fixed',      'INR per kg — factory to JNPT/Nhava Sheva port'),
('sourcing_overhead',           4.00, 'percentage', 'Your overhead % on manufacturer subtotal'),
('currency_buffer',             2.00, 'percentage', 'Exchange rate protection buffer %'),
('your_margin',                15.00, 'percentage', 'Your profit margin % on converted price'),
('packaging_bulk_per_kg',       4.00, 'fixed',      'INR per kg bulk poly bag packaging (inflation-adjusted)'),
('packaging_box_per_1000pcs',  10.00, 'fixed',      'INR per 1000 pcs for small box'),
-- Export costs (FOB add-ons) — fixed INR per shipment / consignment
('customs_clearance_fixed',  3500.00, 'fixed',      'CHA charges for export clearance (INR per shipment)'),
('port_handling_fixed',      2000.00, 'fixed',      'Port/terminal handling (INR per consignment)'),
('documentation_fixed',       800.00, 'fixed',      'Shipping docs — BL, COO, cert (INR per shipment)'),
('insurance_percentage',        0.50, 'percentage', 'Marine insurance % on CIF value');

-- ============================================================
-- FREIGHT MASTER
-- ============================================================
INSERT OR IGNORE INTO freight_master (destination_region, mode, rate_per_kg, handling_charge_fixed, notes) VALUES
('EU', 'sea_lcl', 85.00,  5000.00, 'Sea LCL to European port (INR/kg + min charge)'),
('EU', 'sea_fcl', 55.00,  0.00,    'Sea FCL — rate per kg assumes 20ft container'),
('EU', 'air',     380.00, 2000.00, 'Air freight to EU (INR/kg)'),
('UK', 'sea_lcl', 90.00,  5000.00, 'Sea LCL to Felixstowe/Southampton'),
('UK', 'sea_fcl', 58.00,  0.00,    'Sea FCL to UK'),
('UK', 'air',     400.00, 2000.00, 'Air freight to UK'),
('US', 'sea_lcl', 95.00,  5500.00, 'Sea LCL to US East/West coast'),
('US', 'sea_fcl', 60.00,  0.00,    'Sea FCL to US'),
('US', 'air',     420.00, 2000.00, 'Air freight to US');

-- ============================================================
-- CURRENCY RATES (Manual — user updates these)
-- ============================================================
INSERT OR IGNORE INTO currency_rates (currency_code, rate_vs_inr, buffer_percentage) VALUES
('EUR', 90.50, 2.00),
('USD', 83.80, 2.00),
('GBP', 106.20, 2.00);
