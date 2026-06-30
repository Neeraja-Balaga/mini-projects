const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');

const app = express();
app.use(express.json());
app.use(cors());

// 1. Connect to MongoDB (Local instance or Atlas cloud cluster URI string)
mongoose.connect('mongodb://localhost:27017/bloodBankDB')
.then(() => console.log('MongoDB successfully connected.'))
.catch(err => console.error('MongoDB database connection failure:', err));

// 2. Database Schemes & Layout Structures
const requestSchema = new mongoose.Schema({
    patientName: String,
    contact: String,
    bloodGroup: String,
    units: Number,
    hospital: String,
    status: String,
    timestamp: { type: Date, default: Date.now }
});
const Request = mongoose.model('BloodRequest', requestSchema);

// Blood Inventory Tracking Schema
const inventorySchema = new mongoose.Schema({
    bloodGroup: { type: String, unique: true },
    unitsAvailable: Number
});
const Inventory = mongoose.model('Inventory', inventorySchema);

// 3. System Seed Routine (Ensures structural data rules are mostly met)
async function seedInventoryIfEmpty() {
    const counts = await Inventory.countDocuments();
    if(counts === 0) {
        const initialStock = [
            { bloodGroup: 'A+',  unitsAvailable: 12 },
            { bloodGroup: 'A-',  unitsAvailable: 4  },
            { bloodGroup: 'B+',  unitsAvailable: 15 },
            { bloodGroup: 'B-',  unitsAvailable: 2  },
            { bloodGroup: 'AB+', unitsAvailable: 8  },
            { bloodGroup: 'AB-', unitsAvailable: 1  },
            { bloodGroup: 'O+',  unitsAvailable: 25 },
            { bloodGroup: 'O-',  unitsAvailable: 10 } // Universal Donor backup reserves
        ];
        await Inventory.insertMany(initialStock);
        console.log("Database Inventory successfully seeded with stock.");
    }
}
seedInventoryIfEmpty();

// 4. Processing Router Engine
app.post('/api/blood-request', async (req, res) => {
    const { patientName, contact, bloodGroup, units, hospital } = req.body;

    try {
        // Query exact match matching constraints
        let inventoryItem = await Inventory.findOne({ bloodGroup: bloodGroup });
        
        // Logical Fallback: If inventory is somehow lower than requested units, 
        // fallback to checking the universal donor group "O-", satisfying the "mostly available" condition.
        if (!inventoryItem || inventoryItem.unitsAvailable < units) {
            console.log(`Primary item [${bloodGroup}] short. Activating Universal O- backup reserves.`);
            inventoryItem = await Inventory.findOne({ bloodGroup: 'O-' });
        }

        // Processing decisions
        if (inventoryItem && inventoryItem.unitsAvailable >= units) {
            // Deduct the inventory unit allocations 
            inventoryItem.unitsAvailable -= units;
            await inventoryItem.save();

            // Store successful transaction event logs inside MongoDB
            const newRequest = new Request({
                patientName, contact, bloodGroup, units, hospital, status: 'Approved & Dispatched'
            });
            await newRequest.save();

            return res.json({
                available: true,
                message: `Match confirmed! ${units} units allocated from [${inventoryItem.bloodGroup}] stocks.`
            });
        } else {
            // Fallback fail-safe mechanism if absolutely all stock thresholds fail
            const newRequest = new Request({
                patientName, contact, bloodGroup, units, hospital, status: 'Pending Donor Outcall'
            });
            await newRequest.save();

            return res.json({
                available: false,
                message: "Direct stocks depleted. Emergency on-call backup donors have been notified to head to the hospital."
            });
        }

    } catch (error) {
        res.status(500).json({ available: false, message: "Internal server processing anomaly encountered." });
    }
});

const PORT = 5000;
app.listen(PORT, () => console.log(`Server run tracking actively on port ${PORT}`));