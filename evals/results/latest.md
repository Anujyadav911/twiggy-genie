# Twiggy Genie M6 Evaluation Results

- **Mode:** live-llm
- **Timestamp:** 2026-12-23T05:47:47.905Z
- **Intents Evaluated:** 25
- **Task Success:** 96% (24/25)
- **Total Constraint Violations:** 0
- **Average Tool Calls:** 0.44
- **Average Latency:** 10867 ms
- **Total Estimated Cost:** $0.006536
- **Average Estimated Cost:** $0.000261

| ID | City | Diet | Status | Tools | Latency (ms) | Cost (USD) | Model | Notes |
|---:|---|---|---|---|---:|---:|---|---|
| 1 | Bengaluru | veg | PASS | 0 | 3230 | 0.000112 | groq/openai/gpt-oss-20b |  |
| 2 | Mumbai | jain | PASS | 0 | 1334 | 0.000229 | groq/openai/gpt-oss-120b |  |
| 3 | Chennai | nonveg | PASS | 2 | 3839 | 0.000694 | groq/qwen/qwen3.8-27b | search_restaurants, search_restaurants |
| 4 | Delhi | veg | PASS | 0 | 22604 | 0.000101 | groq/openai/gpt-oss-20b |  |
| 5 | Pune | veg | PASS | 0 | 2801 | 0.000278 | groq/openai/gpt-oss-120b |  |
| 6 | Bengaluru | nonveg | PASS | 0 | 29397 | 0.000114 | groq/openai/gpt-oss-20b |  |
| 7 | Bengaluru | veg | PASS | 0 | 2846 | 0.000271 | groq/openai/gpt-oss-120b |  |
| 8 | Mumbai | nonveg | PASS | 1 | 2221 | 0.000359 | groq/qwen/qwen3.8-27b | search_restaurants |
| 9 | Delhi | jain | PASS | 0 | 13262 | 0.000109 | groq/openai/gpt-oss-20b |  |
| 10 | Hyderabad | veg | PASS | 0 | 2786 | 0.000232 | groq/openai/gpt-oss-120b |  |
| 11 | Pune | veg | PASS | 1 | 1908 | 0.00034 | groq/qwen/qwen3.8-27b | view_cart |
| 12 | Chennai | nonveg | PASS | 0 | 22866 | 0.000105 | groq/openai/gpt-oss-20b |  |
| 13 | Bengaluru | veg | PASS | 0 | 2826 | 0.000224 | groq/openai/gpt-oss-120b |  |
| 14 | Mumbai | veg | PASS | 0 | 32092 | 0.000096 | groq/openai/gpt-oss-20b |  |
| 15 | Delhi | nonveg | PASS | 0 | 2937 | 0.000299 | groq/openai/gpt-oss-120b |  |
| 16 | Hyderabad | jain | PASS | 0 | 30203 | 0.000121 | groq/openai/gpt-oss-20b |  |
| 17 | Pune | veg | PASS | 0 | 2905 | 0.000246 | groq/openai/gpt-oss-120b |  |
| 18 | Chennai | veg | PASS | 1 | 1970 | 0.00034 | groq/qwen/qwen3.8-27b | view_cart |
| 19 | Bengaluru | nonveg | PASS | 0 | 22175 | 0.000105 | groq/openai/gpt-oss-20b |  |
| 20 | Mumbai | veg | PASS | 0 | 2775 | 0.000232 | groq/openai/gpt-oss-120b |  |
| 21 | Delhi | veg | FAIL | 6 | 7409 | 0.001274 | groq/qwen/qwen3.8-27b | Empty assistant response |
| 22 | Hyderabad | nonveg | PASS | 0 | 22082 | 0.000108 | groq/openai/gpt-oss-20b |  |
| 23 | Pune | jain | PASS | 0 | 2973 | 0.000217 | groq/openai/gpt-oss-120b |  |
| 24 | Chennai | veg | PASS | 0 | 29480 | 0.000104 | groq/openai/gpt-oss-20b |  |
| 25 | Bengaluru | veg | PASS | 0 | 2743 | 0.000226 | groq/openai/gpt-oss-120b |  |
