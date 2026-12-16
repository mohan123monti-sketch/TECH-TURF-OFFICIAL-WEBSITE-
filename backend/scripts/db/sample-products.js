// Temporary test data: the 10 sample products shown in the Products-page hero
// (frontend/src/react/sample-products.ts), added to the local database so the
// product grids, cart and wishlist have something to work with.
//
//   npm run script:db:sample-products          add them (safe to run twice)
//   npm run script:db:sample-products:remove   delete them again
//
// Every sample row carries the tag "tt-sample", so removing them never touches
// real products.
import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = path.resolve(__dirname, '../../database/database.sqlite');

const photo = (id) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=800&h=600&q=75`;

const SAMPLES = [
    ['TT Pulse ANC Headphones', 'Audio', 4999, 'Over-ear wireless headphones with active noise cancelling and 40-hour battery.', '1505740420928-5e560c06d30e'],
    ['TT Orbit Lite Smartwatch', 'Wearables', 3499, 'Round-dial fitness watch with heart-rate, SpO2 and 10-day battery.', '1523275335684-37898b6baf30'],
    ['TT SkyHawk 4K Drone', 'Drones', 38999, 'Foldable camera drone with 4K gimbal, GPS return-to-home and 30-minute flight.', '1473968512647-3e447244af8f'],
    ['TT Nova Wireless Earbuds', 'Audio', 2499, 'True-wireless earbuds with low-latency mode and pocket charging case.', '1606220945770-b5b6c2c55bf1'],
    ['TT Vision VR Headset', 'XR', 24999, 'Standalone VR headset with inside-out tracking and hand controllers.', '1617802690992-15d93263d3a9'],
    ['TT Maker Dev Board Kit', 'Electronics', 1899, 'Microcontroller board with sensors, jumpers and a starter project guide.', '1563770660941-20978e870e26'],
    ['TT Orbit Pro Smartwatch', 'Wearables', 7999, 'AMOLED smartwatch with calling, GPS and always-on display.', '1546868871-7041f2a55e12'],
    ['TT Slim Wireless Keyboard', 'Accessories', 2299, 'Low-profile rechargeable keyboard that pairs with three devices.', '1587829741301-dc798b83add3'],
    ['TT Robotic Arm Kit', 'Robotics', 15999, 'Six-axis desktop robotic arm for labs, classrooms and prototyping.', '1581091226825-a6a2a5aee158'],
    ['TT Humanoid Robot Kit', 'Robotics', 49999, 'Programmable humanoid robot platform for AI and robotics research.', '1620712943543-bcc4688e7485'],
];

async function main() {
    const remove = process.argv.includes('--remove');
    const db = await open({ filename: dbPath, driver: sqlite3.Database });
    try {
        if (remove) {
            const r = await db.run("DELETE FROM products WHERE tags = 'tt-sample'");
            console.log(`Removed ${r.changes} sample product(s).`);
            return;
        }
        let added = 0;
        for (const [name, category, price, description, img] of SAMPLES) {
            const exists = await db.get("SELECT id FROM products WHERE tags = 'tt-sample' AND name = ?", [name]);
            if (exists) continue;
            await db.run(
                `INSERT INTO products (name, description, price, stock, category, image_url, status, tags)
                 VALUES (?, ?, ?, ?, ?, ?, 'active', 'tt-sample')`,
                [name, description, price, 25, category, photo(img)]
            );
            added++;
        }
        console.log(`Added ${added} sample product(s); ${SAMPLES.length - added} were already there.`);
    } finally {
        await db.close();
    }
}

main().catch((err) => {
    console.error('Sample products script failed:', err.message);
    process.exit(1);
});
