# Psychometric & Mathematical Framework: Dual-Channel Love Languages Assessment

This framework evaluates an individual’s love language profile across two independent communication channels: **Input (Receptive)** and **Output (Expressive)**, providing a psychometrically sound, scale-invariant alternative to traditional forced-choice quizzes.

---

## 1. Core Architecture

* **Dimensions Evaluated (10 Total Subscales):**
  * **Input (Decoding / How I feel loved):** Words of Affirmation, Quality Time, Physical Touch, Acts of Service, Receiving Gifts.
  * **Output (Encoding / How I express love):** Words of Affirmation, Quality Time, Physical Touch, Acts of Service, Receiving Gifts.
* **Item Format:** Statements evaluating underlying emotional constructs rather than specific daily tasks (e.g., *"handling demanding logistics"* vs. *"making coffee"*).
* **Item Scalability:** Fully scale-invariant. Supports short forms (~30 items) up to clinical/deep inventories (~100 items).

---

## 2. Psychometric Design & UX

### Response Scale (6-Point Forced-Choice Likert)
The scale deliberately omits a neutral midpoint (3 or 4 on a 5/7-point scale) to prevent "fence-sitting" and satisficing:

| Value | Label |
| :---: | :--- |
| **1** | Completely Untrue of Me |
| **2** | Mostly Untrue of Me |
| **3** | Slightly Untrue of Me |
| **4** | Slightly True of Me |
| **5** | Mostly True of Me |
| **6** | Completely True of Me |

### Survey Safeguards (Especially for $N \approx 100$ items)
1. **Interleaving:** Questions from different languages are randomized/interleaved to prevent response sets and straightlining.
2. **Reverse Scoring:** Approximately 10–20% of items are negatively keyed. Invert their raw score before processing:
   $$x_{\text{corrected}} = 7 - x_{\text{raw}}$$
3. **Sub-faceting:** Larger item banks break each love language into distinct facets (e.g., for *Physical Touch*: public affection, comfort/de-escalation, proximity, and intimacy) to prevent repetitive phrasing.
4. **Attention Checks:** For inventories exceeding 50 items, include 1–2 explicit instruction checks (e.g., *"Select 'Slightly Untrue' for this item"*).

---

## 3. The Mathematical Engine

The scoring engine applies **Unit Weighting** and calculates **Category Means**, making it completely immune to imbalances in question counts across categories.

Let:
* $L \in \{\text{Words of Affirmation, Quality Time, Physical Touch, Acts of Service, Receiving Gifts}\}$
* $k_L$ = Total valid items administered for language $L$
* $x_{L, i}$ = Response score for item $i$ ($1$ to $6$)

---

### Step 1: Compute Category Mean ($\bar{x}_L$)
Compute the arithmetic mean for each language independently for both Input and Output:

$$\bar{x}_L = \frac{1}{k_L} \sum_{i=1}^{k_L} x_{L, i} \quad \text{where } \bar{x}_L \in [1.0, 6.0]$$

---

### Step 2: Metric A — Absolute Intensity ($A_L$)
* **Objective:** Measures the individual's baseline capacity or appetite for this channel on an objective 0–100% scale.
* **Psychological Function:** Reflects the "balanced diet" concept; allows a user to score high across multiple channels.

$$A_L = \left( \frac{\bar{x}_L - 1}{6 - 1} \right) \times 100 = \left( \frac{\bar{x}_L - 1}{5} \right) \times 100$$

* $\bar{x}_L = 1.0 \implies A_L = 0\%$
* $\bar{x}_L = 3.5 \implies A_L = 50\%$
* $\bar{x}_L = 6.0 \implies A_L = 100\%$

---

### Step 3: Metric B — Relative Budget Share ($R_L$)
* **Objective:** Standardizes the individual against their *own* internal mean (intra-individual ipsatization).
* **Psychological Function:** Resolves "agreeableness bias" (where an optimistic user rates everything 6/6) and reveals the clear prioritization of needs.

$$R_L = \left( \frac{\bar{x}_L}{\sum_{j=1}^{5} \bar{x}_j} \right) \times 100$$

$$\sum_{L=1}^{5} R_L = 100\%$$

---

## 4. Reporting & Interpretation

The assessment generates two separate profiles: **Receptive Profile (Input)** and **Expressive Profile (Output)**.

### Output Visualization Example

```text
========================================================================
RECEPTIVE PROFILE (Input: How You Feel Loved)
========================================================================
Overall Emotional Need Level: High (Average Absolute Intensity: 81/100)

Rank | Love Language          | Relative Share | Absolute Intensity
------------------------------------------------------------------------
 1   | Quality Time           | 25.4%          | 92% (Essential)
 2   | Words of Affirmation   | 22.1%          | 80% (Strong)
 3   | Physical Touch         | 20.2%          | 74% (Moderate)
 4   | Acts of Service        | 18.0%          | 66% (Moderate)
 5   | Receiving Gifts        | 14.3%          | 52% (Low Priority)
========================================================================
* Relative Share reflects how you divide 100% of your emotional focus.
* Absolute Intensity reflects your baseline need for each expression independently.
```

---

## 5. Summary of Advantages

| Dimension | Traditional Chapman Test | This Framework |
| :--- | :--- | :--- |
| **Input vs. Output** | Conflated into one score | Separated into distinct Receptive & Expressive profiles |
| **Measurement Type** | Binary forced-choice (zero-sum) | Dual metric: Absolute intensity + Relative share |
| **Acquiescence Bias** | Uncontrolled | Controlled via 6-point scale + Ipsatization ($R_L$) |
| **Balanced Diets** | Cannot detect (forces false trade-offs) | Accurately captured by Absolute Intensity ($A_L$) |
| **Scale Scalability** | Fixed item pairs ($\approx 30$) | Scalable to any arbitrary $N$ items (30–100+) using means |